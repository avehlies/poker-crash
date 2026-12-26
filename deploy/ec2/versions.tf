terraform {
  required_version = ">= 1.7"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }

  # State is kept in this folder unless you choose somewhere else. To keep it in
  # an S3 bucket you already have, fill this in and run `terraform init` again.
  # backend "s3" {
  #   bucket       = "your-state-bucket"
  #   key          = "poker-crash/ec2.tfstate"
  #   region       = "us-east-1"
  #   use_lockfile = true # needs Terraform 1.10 or newer
  # }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = merge({ Project = var.name, ManagedBy = "terraform" }, var.tags)
  }
}
