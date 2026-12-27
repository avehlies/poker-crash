/** Just what index.ts uses of the Lambda Node runtime, to avoid adding dependencies. */
declare const process: {
  env: Record<string, string | undefined>;
  pid: number;
  /** For the game's own server (services/server). */
  on(signal: 'SIGTERM' | 'SIGINT', listener: () => void): void;
  exit(code: number): never;
};

declare module '@aws-sdk/client-dynamodb' {
  export class DynamoDBClient {
    constructor(config: object);
    send(command: object): Promise<unknown>;
  }
  export class PutItemCommand {
    constructor(input: object);
  }
  export class UpdateItemCommand {
    constructor(input: object);
  }
  export class DeleteItemCommand {
    constructor(input: object);
  }
}

declare module '@aws-sdk/client-sns' {
  export class SNSClient {
    constructor(config: object);
    send(command: object): Promise<unknown>;
  }
  export class PublishCommand {
    constructor(input: object);
  }
}
