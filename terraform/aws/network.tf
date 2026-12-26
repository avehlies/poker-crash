# The default VPC: a public subnet per AZ with an internet gateway, which is all one instance needs.
data "aws_vpc" "default" {
  default = true
}

data "aws_subnets" "default" {
  filter {
    name   = "vpc-id"
    values = [data.aws_vpc.default.id]
  }
  filter {
    name   = "default-for-az"
    values = ["true"]
  }
}

# Only Cloudflare's edge may reach the server, and only on 443. No SSH: shells go through SSM Session Manager.
data "cloudflare_ip_ranges" "this" {}

resource "aws_security_group" "web" {
  name        = "poker-crash-web"
  description = "HTTPS from Cloudflare only"
  vpc_id      = data.aws_vpc.default.id
}

resource "aws_vpc_security_group_ingress_rule" "https_from_cloudflare" {
  for_each          = toset(data.cloudflare_ip_ranges.this.ipv4_cidrs)
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = each.value
  ip_protocol       = "tcp"
  from_port         = 443
  to_port           = 443
  description       = "Cloudflare"
}

resource "aws_vpc_security_group_egress_rule" "all" {
  security_group_id = aws_security_group.web.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}
