#!/bin/bash
# Switches this server to an image tag. deploy.sh runs it through Session Manager.
# If the new image does not become healthy, the one before it is started again.
set -euo pipefail
export HOME=/root # where Docker finds the registry login helper
cd /opt/poker-crash
tag="${1:?usage: update.sh <image tag>}"

start() {
  IMAGE_TAG=$1 docker compose up --detach --wait --wait-timeout 120 --remove-orphans
}

IMAGE_TAG=$tag docker compose pull --quiet
if ! start "$tag"; then
  echo "$tag did not start." >&2
  if [ -f .env ]; then
    previous=$(sed -n 's/^IMAGE_TAG=//p' .env)
    start "$previous" && echo "Went back to $previous." >&2
  fi
  exit 1
fi

echo "IMAGE_TAG=$tag" > .env
docker image prune --all --force > /dev/null
echo "Running $tag"
