# Daily Tide scores (Discord): the game is a static site, so a small public API takes a finished run, a Lambda replays
# it and publishes the score to SNS, which fans into one SQS queue (with a dead-letter queue) that a second Lambda
# drains into a Discord webhook. Build the intake before planning: `npm run build:intake`.

# --- Topic and queues ------------------------------------------------------------------------------------
resource "aws_sns_topic" "daily_scores" {
  name = "poker-crash-daily-scores"
}

resource "aws_sqs_queue" "daily_scores_dlq" {
  name                      = "poker-crash-daily-scores-dlq"
  message_retention_seconds = 14 * 24 * 60 * 60
}

resource "aws_sqs_queue" "daily_scores" {
  name = "poker-crash-daily-scores"
  # At least 6x the Lambda timeout (30s), as AWS recommends for Lambda event sources.
  visibility_timeout_seconds = 180
  redrive_policy = jsonencode({
    deadLetterTargetArn = aws_sqs_queue.daily_scores_dlq.arn
    maxReceiveCount     = 3
  })
}

# Without this the subscription exists but nothing arrives: SQS drops messages from senders it doesn't allow.
data "aws_iam_policy_document" "daily_scores_queue" {
  statement {
    sid       = "AllowTopicToSend"
    actions   = ["sqs:SendMessage"]
    resources = [aws_sqs_queue.daily_scores.arn]
    principals {
      type        = "Service"
      identifiers = ["sns.amazonaws.com"]
    }
    condition {
      test     = "ArnEquals"
      variable = "aws:SourceArn"
      values   = [aws_sns_topic.daily_scores.arn]
    }
  }
}

resource "aws_sqs_queue_policy" "daily_scores" {
  queue_url = aws_sqs_queue.daily_scores.id
  policy    = data.aws_iam_policy_document.daily_scores_queue.json
}

# Raw delivery: the SQS message body is the event JSON itself, not an SNS envelope.
resource "aws_sns_topic_subscription" "daily_scores" {
  topic_arn            = aws_sns_topic.daily_scores.arn
  protocol             = "sqs"
  endpoint             = aws_sqs_queue.daily_scores.arn
  raw_message_delivery = true
  depends_on           = [aws_sqs_queue_policy.daily_scores]
}

data "aws_iam_policy_document" "lambda_assume" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["lambda.amazonaws.com"]
    }
  }
}

# --- The Discord Lambda ----------------------------------------------------------------------------------
data "archive_file" "daily_scores" {
  type        = "zip"
  source_file = "${path.module}/lambda/daily_scores.py"
  output_path = "${path.module}/.build/daily_scores.zip"
  # Fixed so the zip hash is the same on every machine (the source file's mode would otherwise leak in).
  output_file_mode = "0644"
}

resource "aws_cloudwatch_log_group" "daily_scores" {
  name              = "/aws/lambda/poker-crash-daily-scores"
  retention_in_days = 14
}

resource "aws_iam_role" "daily_scores" {
  name               = "poker-crash-daily-scores"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

# No KMS statement: the webhook is a SecureString under the AWS-managed aws/ssm key, which any principal allowed to
# read the parameter can decrypt.
data "aws_iam_policy_document" "daily_scores_lambda" {
  statement {
    sid       = "ReadQueue"
    actions   = ["sqs:ReceiveMessage", "sqs:DeleteMessage", "sqs:GetQueueAttributes"]
    resources = [aws_sqs_queue.daily_scores.arn]
  }
  statement {
    sid       = "ReadWebhook"
    actions   = ["ssm:GetParameter"]
    resources = [aws_ssm_parameter.discord_webhook.arn]
  }
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.daily_scores.arn}:*"]
  }
}

resource "aws_iam_role_policy" "daily_scores" {
  role   = aws_iam_role.daily_scores.id
  policy = data.aws_iam_policy_document.daily_scores_lambda.json
}

# Not in a VPC: it needs the internet to reach Discord, and a VPC would need a NAT gateway.
resource "aws_lambda_function" "daily_scores" {
  function_name    = "poker-crash-daily-scores"
  role             = aws_iam_role.daily_scores.arn
  runtime          = "python3.13"
  handler          = "daily_scores.handler"
  filename         = data.archive_file.daily_scores.output_path
  source_code_hash = data.archive_file.daily_scores.output_base64sha256
  # A batch of 10 posts at up to 5s each must mostly fit, or the whole batch is retried (and re-posted).
  timeout     = 30
  memory_size = 128

  environment {
    variables = {
      WEBHOOK_PARAM = aws_ssm_parameter.discord_webhook.name
    }
  }

  depends_on = [aws_cloudwatch_log_group.daily_scores, aws_iam_role_policy.daily_scores]
}

resource "aws_lambda_event_source_mapping" "daily_scores" {
  event_source_arn = aws_sqs_queue.daily_scores.arn
  function_name    = aws_lambda_function.daily_scores.arn
  batch_size       = 10
  # Failed records go back to the queue (and on to the DLQ) one by one instead of retrying the whole batch.
  function_response_types = ["ReportBatchItemFailures"]

  scaling_config {
    # The minimum SQS allows; keeps the posting rate under Discord's per-webhook rate limit.
    maximum_concurrency = 2
  }
}

# --- The intake ------------------------------------------------------------------------------------------
# Rate limit counters and the runs already posted. Every item expires.
resource "aws_dynamodb_table" "daily_scores" {
  name         = "poker-crash-daily-scores"
  billing_mode = "PAY_PER_REQUEST"
  hash_key     = "id"

  attribute {
    name = "id"
    type = "S"
  }

  ttl {
    attribute_name = "expiresAt"
    enabled        = true
  }
}

data "archive_file" "score_intake" {
  type             = "zip"
  source_file      = "${path.module}/.build/intake/index.mjs"
  output_path      = "${path.module}/.build/score_intake.zip"
  output_file_mode = "0644"
}

resource "aws_cloudwatch_log_group" "score_intake" {
  name              = "/aws/lambda/poker-crash-score-intake"
  retention_in_days = 14
}

resource "aws_iam_role" "score_intake" {
  name               = "poker-crash-score-intake"
  assume_role_policy = data.aws_iam_policy_document.lambda_assume.json
}

data "aws_iam_policy_document" "score_intake" {
  statement {
    sid       = "CountAndDedupe"
    actions   = ["dynamodb:PutItem", "dynamodb:UpdateItem", "dynamodb:DeleteItem"]
    resources = [aws_dynamodb_table.daily_scores.arn]
  }
  statement {
    sid       = "Publish"
    actions   = ["sns:Publish"]
    resources = [aws_sns_topic.daily_scores.arn]
  }
  statement {
    sid       = "WriteLogs"
    actions   = ["logs:CreateLogStream", "logs:PutLogEvents"]
    resources = ["${aws_cloudwatch_log_group.score_intake.arn}:*"]
  }
}

resource "aws_iam_role_policy" "score_intake" {
  role   = aws_iam_role.score_intake.id
  policy = data.aws_iam_policy_document.score_intake.json
}

# No reserved concurrency (new AWS accounts have too little to set any aside); the API's throttle is the limit.
resource "aws_lambda_function" "score_intake" {
  function_name    = "poker-crash-score-intake"
  role             = aws_iam_role.score_intake.arn
  runtime          = "nodejs24.x"
  architectures    = ["arm64"]
  handler          = "index.handler"
  filename         = data.archive_file.score_intake.output_path
  source_code_hash = data.archive_file.score_intake.output_base64sha256
  timeout          = 10
  # Replaying a game is CPU work, and CPU comes with memory.
  memory_size = 512

  environment {
    variables = {
      TABLE_NAME = aws_dynamodb_table.daily_scores.name
      TOPIC_ARN  = aws_sns_topic.daily_scores.arn
    }
  }

  depends_on = [aws_cloudwatch_log_group.score_intake, aws_iam_role_policy.score_intake]
}

# --- The public API --------------------------------------------------------------------------------------
resource "aws_apigatewayv2_api" "daily_scores" {
  name          = "poker-crash-daily-scores"
  protocol_type = "HTTP"

  cors_configuration {
    allow_origins = ["https://${var.domain}"]
    allow_methods = ["POST"]
    allow_headers = ["content-type"]
  }
}

resource "aws_apigatewayv2_integration" "daily_scores" {
  api_id                 = aws_apigatewayv2_api.daily_scores.id
  integration_type       = "AWS_PROXY"
  integration_uri        = aws_lambda_function.score_intake.invoke_arn
  payload_format_version = "2.0"
}

resource "aws_apigatewayv2_route" "daily_scores" {
  api_id    = aws_apigatewayv2_api.daily_scores.id
  route_key = "POST /daily-scores"
  target    = "integrations/${aws_apigatewayv2_integration.daily_scores.id}"
}

resource "aws_apigatewayv2_stage" "daily_scores" {
  api_id      = aws_apigatewayv2_api.daily_scores.id
  name        = "$default"
  auto_deploy = true

  # For all callers together.
  default_route_settings {
    throttling_rate_limit  = 5
    throttling_burst_limit = 10
  }
}

resource "aws_lambda_permission" "daily_scores_api" {
  statement_id  = "AllowDailyScoresApi"
  action        = "lambda:InvokeFunction"
  function_name = aws_lambda_function.score_intake.function_name
  principal     = "apigateway.amazonaws.com"
  source_arn    = "${aws_apigatewayv2_api.daily_scores.execution_arn}/*/POST/daily-scores"
}
