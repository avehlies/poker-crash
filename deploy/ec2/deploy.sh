#!/usr/bin/env bash
# Builds the game, pushes it to ECR and switches the server to it.
#   ./deploy.sh        build and deploy the current commit
#   ./deploy.sh <tag>  go back to an image that was pushed before
set -euo pipefail
cd "$(dirname "$0")"

for tool in aws docker git terraform; do
  command -v "$tool" > /dev/null || { echo "Install $tool first." >&2; exit 1; }
done

image=$(terraform output -raw repository_url)
instance=$(terraform output -raw instance_id)
url=$(terraform output -raw url)
AWS_REGION=$(terraform output -raw region)
export AWS_REGION AWS_DEFAULT_REGION=$AWS_REGION AWS_PAGER="" # versions 1 and 2 of the AWS CLI

aws ecr get-login-password | docker login --username AWS --password-stdin "${image%%/*}"

if [ $# -gt 0 ]; then
  tag=$1
  [[ $tag =~ ^[A-Za-z0-9_][A-Za-z0-9_.-]*$ ]] || { echo "Not an image tag: $tag" >&2; exit 1; }
  docker buildx imagetools inspect "$image:$tag" > /dev/null
else
  tag=$(git rev-parse --short=12 HEAD)
  if [ -n "$(git status --porcelain)" ]; then
    tag="$tag-dirty-$(date -u +%Y%m%d%H%M%S)"
    echo "There are uncommitted changes, so this image is tagged $tag."
  fi
  docker buildx build --platform linux/arm64 --provenance=false --tag "$image:$tag" --push ../..
fi

echo "Waiting for the server to be reachable..."
for attempt in {1..60}; do
  status=$(aws ssm describe-instance-information \
    --filters "Key=InstanceIds,Values=$instance" \
    --query 'InstanceInformationList[0].PingStatus' --output text)
  [ "$status" = Online ] && break
  [ "$attempt" = 60 ] && { echo "Session Manager cannot reach $instance." >&2; exit 1; }
  sleep 5
done

# On a new server, first boot has to finish installing Docker.
command=$(aws ssm send-command \
  --instance-ids "$instance" \
  --document-name AWS-RunShellScript \
  --comment "Deploy poker-crash $tag" \
  --parameters "{\"commands\":[\"cloud-init status --wait > /dev/null || true\",\"/opt/poker-crash/update.sh $tag\"]}" \
  --query Command.CommandId --output text)

echo "Switching the server to $tag..."
status=Pending
for _ in {1..120}; do
  sleep 5
  status=$(aws ssm get-command-invocation --command-id "$command" --instance-id "$instance" \
    --query Status --output text)
  case $status in Pending | InProgress | Delayed) ;; *) break ;; esac
done
aws ssm get-command-invocation --command-id "$command" --instance-id "$instance" \
  --query '[StandardOutputContent,StandardErrorContent]' --output text
[ "$status" = Success ] || { echo "Deploy failed: $status" >&2; exit 1; }

# Only an image that started becomes the one a replacement server boots with.
docker buildx imagetools create --tag "$image:latest" "$image:$tag"
echo "Deployed $tag to $url"
