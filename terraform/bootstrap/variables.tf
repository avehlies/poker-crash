variable "aws_account_id" {
  type        = string
  description = "Poker Crash's own AWS account. Terraform refuses to run with credentials for any other account."

  validation {
    condition     = can(regex("^[0-9]{12}$", var.aws_account_id))
    error_message = "Give the 12-digit account ID, in quotes."
  }
}

variable "region" {
  type    = string
  default = "us-east-2"
}

variable "budget_email" {
  type        = string
  description = "Where budget alerts go."
}

variable "monthly_budget_usd" {
  type    = number
  default = 15
}
