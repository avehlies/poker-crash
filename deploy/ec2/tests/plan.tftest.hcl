# Plans against a mocked AWS, so it needs no account: `terraform test`.
mock_provider "aws" {
  mock_data "aws_ssm_parameter" {
    defaults = { insecure_value = "ami-0123456789abcdef0" }
  }
  mock_resource "aws_ecr_repository" {
    defaults = {
      arn            = "arn:aws:ecr:us-east-1:123456789012:repository/poker-crash"
      repository_url = "123456789012.dkr.ecr.us-east-1.amazonaws.com/poker-crash"
    }
  }
}

variables {
  domain_name = "poker.example.com"
}

run "own_dns" {
  assert {
    condition     = length(aws_route53_record.web) == 0
    error_message = "No zone was given, so no DNS record should be made."
  }
  assert {
    condition     = strcontains(aws_instance.web.user_data, "image: 123456789012.dkr.ecr.us-east-1.amazonaws.com/poker-crash:$${IMAGE_TAG:-latest}")
    error_message = "The server should run the image from the repository."
  }
  assert {
    condition     = strcontains(aws_instance.web.user_data, "\npoker.example.com {\n")
    error_message = "Caddy should serve the domain."
  }
  assert {
    condition     = toset([for r in aws_vpc_security_group_ingress_rule.web : r.from_port]) == toset([80, 443])
    error_message = "Only the web ports should be open."
  }
}

run "route53" {
  variables {
    route53_zone_id = "Z0123456789ABCDEFGHIJ"
  }
  assert {
    condition     = aws_route53_record.web[0].name == "poker.example.com"
    error_message = "The DNS record should be made in the given zone."
  }
}

run "rejects_url_as_domain" {
  command = plan
  variables {
    domain_name = "https://poker.example.com"
  }
  expect_failures = [var.domain_name]
}

run "rejects_intel_instance" {
  command = plan
  variables {
    instance_type = "t3.micro"
  }
  expect_failures = [var.instance_type]
}
