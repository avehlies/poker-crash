#!/bin/bash
# Applies the release uploaded at s3://$DEPLOY_BUCKET/releases/<sha>/ to the k3s server through SSM Run Command, waits
# for it to finish (up to 15 minutes), and prints the server's output. Exits 0 only if the command succeeded.
# Used by deploy.yml both to apply a new release and to roll back to the previous one.
#
#   DEPLOY_BUCKET=... .github/scripts/ssm-apply.sh <release sha>
set -euo pipefail

sha=${1:?usage: ssm-apply.sh <release sha>}
: "${DEPLOY_BUCKET:?DEPLOY_BUCKET must be set}"

dir="/opt/poker-crash/releases/$sha"
src="s3://$DEPLOY_BUCKET/releases/$sha/"
params=$(jq -nc --arg dir "$dir" --arg src "$src" \
  '{commands: ["set -euo pipefail", "aws s3 cp --recursive \($src) \($dir)/", "bash \($dir)/poker-crash-deploy.sh apply \($dir)"], executionTimeout: ["900"]}')
command_id=$(aws ssm send-command \
  --document-name AWS-RunShellScript \
  --targets Key=tag:Name,Values=poker-crash-k3s \
  --comment "poker-crash $sha" \
  --parameters "$params" \
  --query Command.CommandId --output text)
echo "SSM command $command_id"

# Poll for up to 15 minutes, then print the server's output either way.
status=None
for _ in $(seq 180); do
  status=$(aws ssm list-command-invocations --command-id "$command_id" --query 'CommandInvocations[0].Status' --output text)
  case "$status" in
    Pending | InProgress | Delayed | None) sleep 5 ;;
    *) break ;;
  esac
done
aws ssm list-command-invocations --command-id "$command_id" --details \
  --query 'CommandInvocations[0].CommandPlugins[0].[Output]' --output text
echo "Status: $status"
[ "$status" = "Success" ]
