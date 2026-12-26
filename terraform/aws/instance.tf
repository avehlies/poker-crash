data "aws_ssm_parameter" "al2023_arm64" {
  name = "/aws/service/ami-amazon-linux-latest/al2023-ami-kernel-default-arm64"
}

resource "aws_instance" "k3s" {
  ami                    = data.aws_ssm_parameter.al2023_arm64.value
  instance_type          = var.instance_type
  subnet_id              = sort(data.aws_subnets.default.ids)[0]
  vpc_security_group_ids = [aws_security_group.web.id]
  iam_instance_profile   = aws_iam_instance_profile.k3s.name

  user_data = templatefile("${path.module}/user_data.sh.tftpl", {
    k3s_version   = var.k3s_version
    deploy_bucket = aws_s3_bucket.deploy.bucket
  })
  # The box is cattle: a changed bootstrap script builds a fresh one, which redeploys the last release itself.
  user_data_replace_on_change = true

  root_block_device {
    volume_type = "gp3"
    volume_size = var.root_volume_gb
    encrypted   = true
  }

  # IMDSv2 only, and one hop: the pods need nothing from AWS, so they can't reach the instance role.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  dynamic "instance_market_options" {
    for_each = var.spot ? [1] : []
    content {
      market_type = "spot"
      spot_options {
        spot_instance_type             = "persistent"
        instance_interruption_behavior = "stop"
      }
    }
  }

  tags = { Name = "poker-crash-k3s" }

  lifecycle {
    # New AMIs come out every few weeks; don't rebuild the box for each one.
    ignore_changes = [ami]
  }
}

# A fixed address, so the DNS record survives stop/start and Spot interruptions.
resource "aws_eip" "k3s" {
  domain   = "vpc"
  instance = aws_instance.k3s.id
  tags     = { Name = "poker-crash-k3s" }
}
