# The server reads these from SSM Parameter Store (standard tier: free) under /poker-crash/. The deploy script turns
# them into a Kubernetes Secret. (The Discord webhook is for the daily-scores Lambda only; iam.tf keeps the server out.)

# Created with a placeholder and then never touched, so the real URL stays out of Terraform state. Set it with:
#   aws ssm put-parameter --overwrite --type SecureString --name /poker-crash/discord/daily-scores-webhook --value '...'
resource "aws_ssm_parameter" "discord_webhook" {
  name        = "/poker-crash/discord/daily-scores-webhook"
  description = "Discord webhook URL the daily-scores Lambda posts to. Leave as 'unset' to drop events."
  type        = "SecureString"
  value       = "unset"

  lifecycle {
    ignore_changes = [value]
  }
}

# Origin certificate for Cloudflare → server TLS ("Full (strict)"). Cloudflare signs it with its Origin CA,
# which only Cloudflare's edge trusts; that's fine, since browsers never talk to the server directly.
resource "tls_private_key" "origin" {
  algorithm = "RSA"
  rsa_bits  = 2048
}

resource "tls_cert_request" "origin" {
  private_key_pem = tls_private_key.origin.private_key_pem
  subject {
    common_name = var.domain
  }
}

resource "cloudflare_origin_ca_certificate" "origin" {
  csr                = tls_cert_request.origin.cert_request_pem
  hostnames          = [var.domain]
  request_type       = "origin-rsa"
  requested_validity = 5475
}

resource "aws_ssm_parameter" "origin_cert" {
  name  = "/poker-crash/origin-tls/cert"
  type  = "SecureString"
  value = cloudflare_origin_ca_certificate.origin.certificate
}

resource "aws_ssm_parameter" "origin_key" {
  name  = "/poker-crash/origin-tls/key"
  type  = "SecureString"
  value = tls_private_key.origin.private_key_pem
}
