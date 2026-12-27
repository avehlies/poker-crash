#!/bin/bash
# Runs on the k3s server (as root, via SSM Run Command or first boot). Shipped with each release.
#
#   poker-crash-deploy.sh apply <release dir>   sync secrets, apply <dir>/manifests.yaml, wait for the rollout
#   poker-crash-deploy.sh secrets               sync secrets only (the systemd timer runs this every 6 hours)
#
# Secrets come from SSM Parameter Store under /poker-crash/ (see terraform/aws/secrets.tf).
set -euo pipefail

export KUBECONFIG=/etc/rancher/k3s/k3s.yaml
export PATH="/usr/local/bin:$PATH"

imds() {
  local token
  token=$(curl -sf -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60')
  curl -sf -H "X-aws-ec2-metadata-token: $token" "http://169.254.169.254/latest/$1"
}

AWS_REGION=$(imds meta-data/placement/region)
export AWS_REGION AWS_DEFAULT_REGION=$AWS_REGION
ACCOUNT_ID=$(imds dynamic/instance-identity/document | jq -r .accountId)
REGISTRY="$ACCOUNT_ID.dkr.ecr.$AWS_REGION.amazonaws.com"

param() {
  aws ssm get-parameter --with-decryption --name "/poker-crash/$1" --query Parameter.Value --output text
}

apply_stdin() { kubectl apply -f - >/dev/null; }

sync_secrets() {
  kubectl create namespace poker-crash --dry-run=client -o yaml | apply_stdin

  # Same Secret `kubectl create secret tls` makes, without writing the key to a file first.
  kubectl -n poker-crash create secret generic origin-tls --type=kubernetes.io/tls \
    --from-literal=tls.crt="$(param origin-tls/cert)" \
    --from-literal=tls.key="$(param origin-tls/key)" \
    --dry-run=client -o yaml | apply_stdin

  # ECR logins expire after 12 hours; the timer below refreshes this one every 6.
  kubectl -n poker-crash create secret docker-registry ecr \
    --docker-server="$REGISTRY" --docker-username=AWS \
    --docker-password="$(aws ecr get-login-password)" \
    --dry-run=client -o yaml | apply_stdin

  echo "secrets synced"
}

install_timer() {
  install -m 0755 "$0" /usr/local/sbin/poker-crash-deploy
  cat > /etc/systemd/system/poker-crash-secrets.service <<'UNIT'
[Unit]
Description=Sync poker-crash secrets and ECR login into k3s
After=k3s.service

[Service]
Type=oneshot
ExecStart=/usr/local/sbin/poker-crash-deploy secrets
UNIT
  cat > /etc/systemd/system/poker-crash-secrets.timer <<'UNIT'
[Unit]
Description=Refresh poker-crash secrets every 6 hours

[Timer]
OnBootSec=2min
OnUnitActiveSec=6h

[Install]
WantedBy=timers.target
UNIT
  systemctl daemon-reload
  systemctl enable --now poker-crash-secrets.timer
}

apply_release() {
  local dir=$1
  sync_secrets
  install_timer

  kubectl apply -f "$dir/manifests.yaml"
  kubectl -n poker-crash rollout status deployment/web --timeout=5m
  # A rollback to a release from before versus has no such deployment in its manifests.
  if grep -q 'name: versus' "$dir/manifests.yaml"; then
    kubectl -n poker-crash rollout status deployment/versus --timeout=3m
  fi
  kubectl -n poker-crash get pods -o wide
}

case "${1:-}" in
  apply) apply_release "${2:?release dir}" ;;
  secrets) sync_secrets ;;
  *)
    echo "usage: $0 apply <release dir> | secrets" >&2
    exit 2
    ;;
esac
