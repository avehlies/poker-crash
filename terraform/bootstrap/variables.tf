variable "aws_account_id" {
  type        = string
  description = "The AWS account, shared with bringo. Terraform refuses to run with credentials for any other account."

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Give the 12-digit account ID, in quotes."
  }
}

variable "region" {
  type    = string
  default = "us-east-2"
}
