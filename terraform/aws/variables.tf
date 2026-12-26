variable "region" {
  type    = string
  default = "us-east-2"
}

variable "domain" {
  type        = string
  description = "Host name the game is served on, e.g. poker.example.com. Must be in the Cloudflare zone."

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]{2,}$", var.domain))
    error_message = "Give a lowercase host name only, without https:// or a path."
  }
}

variable "cloudflare_zone_id" {
  type        = string
  description = "Zone ID of the domain in Cloudflare."
}

variable "manage_zone_settings" {
  type        = bool
  default     = true
  description = "Set the whole zone to Full (strict) TLS and always HTTPS. Set false for a zone another stack manages, such as bringo.games."
}

variable "instance_type" {
  type        = string
  default     = "t4g.small"
  description = "Must be ARM (Graviton): the image is built for arm64."
}

variable "spot" {
  type        = bool
  default     = true
  description = "Run as a persistent Spot instance that stops (not terminates) when AWS reclaims it. Roughly a third of the on-demand price; the site is down during an interruption."
}

variable "root_volume_gb" {
  type    = number
  default = 12
}

variable "k3s_version" {
  type    = string
  default = "v1.36.6+k3s1"
}

variable "github_repo" {
  type        = string
  default     = "avehlies/poker-crash"
  description = "owner/name of the repository whose Deploy workflow may push images and deploy."
}

variable "github_oidc_sub_prefix" {
  type        = string
  default     = ""
  description = <<-EOT
    For a repo that uses GitHub's immutable OIDC subjects, the `sub_claim_prefix` from
    `gh api repos/OWNER/REPO/actions/oidc/customization/sub`, e.g. "repo:owner@123/name@456".
    Leave empty for name-based subjects.
  EOT
}

variable "create_github_oidc_provider" {
  type        = bool
  default     = false
  description = "An AWS account can hold only one GitHub OIDC provider, and bringo-terraform makes it. Set true in an account without one."
}
