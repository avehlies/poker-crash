output "public_ip" {
  value = aws_eip.k3s.public_ip
}

output "instance_id" {
  value = aws_instance.k3s.id
}

output "ecr_repository_url" {
  value = aws_ecr_repository.web.repository_url
}

output "deploy_bucket" {
  value = aws_s3_bucket.deploy.bucket
}

output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}

output "github_variables_commands" {
  description = "Run these once so the Deploy workflow knows where to deploy."
  value       = <<-EOT
    gh variable set AWS_REGION --repo ${var.github_repo} --env production --body ${var.region}
    gh variable set AWS_ROLE_ARN --repo ${var.github_repo} --env production --body ${aws_iam_role.github_deploy.arn}
    gh variable set ECR_REPOSITORY_URL --repo ${var.github_repo} --env production --body ${aws_ecr_repository.web.repository_url}
    gh variable set DEPLOY_BUCKET --repo ${var.github_repo} --env production --body ${aws_s3_bucket.deploy.bucket}
    gh variable set SITE_URL --repo ${var.github_repo} --env production --body https://${var.domain}
  EOT
}
