output "url" {
  description = "Where the game is served once DNS points at the server."
  value       = "https://${var.domain_name}"
}

output "public_ip" {
  description = "The server's fixed address. Point an A record for domain_name at it."
  value       = aws_eip.web.public_ip
}

output "instance_id" {
  description = "For `aws ssm start-session --target`."
  value       = aws_instance.web.id
}

output "repository_url" {
  description = "Where deploy.sh pushes the image."
  value       = aws_ecr_repository.game.repository_url
}

output "region" {
  description = "Region everything is in."
  value       = var.region
}
