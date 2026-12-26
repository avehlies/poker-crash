data "aws_ssm_parameter" "ubuntu" {
  name = "/aws/service/canonical/ubuntu/server/24.04/stable/current/arm64/hvm/ebs-gp3/ami-id"
}

resource "aws_iam_role" "server" {
  name = "${var.name}-server"

  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Effect    = "Allow"
      Action    = "sts:AssumeRole"
      Principal = { Service = "ec2.amazonaws.com" }
    }]
  })
}

resource "aws_iam_role_policy_attachment" "session_manager" {
  role       = aws_iam_role.server.name
  policy_arn = "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}

resource "aws_iam_role_policy" "pull_image" {
  name = "pull-image"
  role = aws_iam_role.server.id

  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      {
        Effect   = "Allow"
        Action   = "ecr:GetAuthorizationToken"
        Resource = "*"
      },
      {
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability",
          "ecr:BatchGetImage",
          "ecr:GetDownloadUrlForLayer",
        ]
        Resource = aws_ecr_repository.game.arn
      },
    ]
  })
}

resource "aws_iam_instance_profile" "server" {
  name = "${var.name}-server"
  role = aws_iam_role.server.name
}

resource "aws_instance" "web" {
  ami                  = data.aws_ssm_parameter.ubuntu.insecure_value
  instance_type        = var.instance_type
  iam_instance_profile = aws_iam_instance_profile.server.name

  user_data = templatefile("${path.module}/files/setup.sh.tftpl", {
    registry  = split("/", aws_ecr_repository.game.repository_url)[0]
    compose   = templatefile("${path.module}/files/compose.yaml.tftpl", { image = aws_ecr_repository.game.repository_url })
    caddyfile = templatefile("${path.module}/files/Caddyfile.tftpl", { domain_name = var.domain_name })
    update    = file("${path.module}/files/update.sh")
  })
  user_data_replace_on_change = true

  primary_network_interface {
    network_interface_id = aws_network_interface.web.id
  }

  root_block_device {
    volume_type = "gp3"
    volume_size = 10
    encrypted   = true
  }

  # Tokens only, and one hop, so containers cannot read the server's credentials.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 1
  }

  tags        = { Name = var.name }
  volume_tags = { Name = var.name }

  lifecycle {
    # A newer Ubuntu image should not replace a running server. See the guide
    # for replacing it on purpose.
    ignore_changes = [ami]
  }

  # First boot installs packages and pulls the image, so it needs all of these.
  depends_on = [
    aws_eip.web,
    aws_iam_role_policy.pull_image,
    aws_iam_role_policy_attachment.session_manager,
    aws_route.internet,
    aws_route_table_association.public,
    aws_vpc_security_group_egress_rule.all,
  ]
}
