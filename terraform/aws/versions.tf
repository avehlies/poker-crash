terraform {
  required_version = ">= 1.10"

  # Partial config: bucket and region come from backend.hcl (see backend.hcl.example).
  backend "s3" {
    key          = "poker-crash/aws.tfstate"
    use_lockfile = true
    encrypt      = true
  }

  required_providers {
    archive = {
      source  = "hashicorp/archive"
      version = "~> 2.0"
    }
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
    cloudflare = {
      source  = "cloudflare/cloudflare"
      version = "~> 5.0"
    }
    tls = {
      source  = "hashicorp/tls"
      version = "~> 4.0"
    }
  }
}

provider "aws" {
  region              = var.region
  allowed_account_ids = [var.aws_account_id]

  default_tags {
    tags = { project = "poker-crash" }
  }
}

# Reads CLOUDFLARE_API_TOKEN from the environment.
provider "cloudflare" {}

data "aws_caller_identity" "current" {}
