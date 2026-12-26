/** The intake Lambda: DynamoDB and SNS around handler.ts. The runtime provides the AWS SDK. */
import { DeleteItemCommand, DynamoDBClient, PutItemCommand, UpdateItemCommand } from '@aws-sdk/client-dynamodb';
import { PublishCommand, SNSClient } from '@aws-sdk/client-sns';
import { createHandler, LIMITS, type Store } from './handler';

const dynamo = new DynamoDBClient({});
const sns = new SNSClient({});
const TableName = process.env.TABLE_NAME as string;
const TopicArn = process.env.TOPIC_ARN as string;

/** False when the write's condition did not hold. */
async function conditional(write: Promise<unknown>): Promise<boolean> {
  try {
    await write;
    return true;
  } catch (error) {
    if ((error as Error).name === 'ConditionalCheckFailedException') return false;
    throw error;
  }
}

const store: Store = {
  increment: (key, limit, expiresAt) =>
    conditional(
      dynamo.send(
        new UpdateItemCommand({
          TableName,
          Key: { id: { S: key } },
          UpdateExpression: 'ADD #hits :one SET expiresAt = :expires',
          ConditionExpression: 'attribute_not_exists(#hits) OR #hits < :limit',
          ExpressionAttributeNames: { '#hits': 'hits' },
          ExpressionAttributeValues: {
            ':one': { N: '1' },
            ':limit': { N: String(limit) },
            ':expires': { N: String(expiresAt) },
          },
        }),
      ),
    ),
  putNew: (key, expiresAt) =>
    conditional(
      dynamo.send(
        new PutItemCommand({
          TableName,
          Item: { id: { S: key }, expiresAt: { N: String(expiresAt) } },
          ConditionExpression: 'attribute_not_exists(#id)',
          ExpressionAttributeNames: { '#id': 'id' },
        }),
      ),
    ),
  delete: async (key) => {
    await dynamo.send(new DeleteItemCommand({ TableName, Key: { id: { S: key } } }));
  },
};

export const handler = createHandler({
  now: () => new Date(),
  store,
  publish: async (message) => {
    await sns.send(
      new PublishCommand({
        TopicArn,
        Message: JSON.stringify(message),
        MessageAttributes: { event_type: { DataType: 'String', StringValue: message.event_type } },
      }),
    );
  },
  limits: LIMITS,
  log: (message) => console.log(message),
});
