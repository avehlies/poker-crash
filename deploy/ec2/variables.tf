variable "domain_name" {
  description = "Host name the game is served on, such as poker.example.com. HTTPS needs a real name."
  type        = string

  validation {
    condition     = can(regex("^([a-z0-9]([a-z0-9-]*[a-z0-9])?\\.)+[a-z]([a-z0-9-]*[a-z0-9])$", var.domain_name))
    error_message = "Give a lowercase host name only, such as poker.example.com, without https:// or a path."
  }
}

variable "route53_zone_id" {
  description = "Route 53 hosted zone to add the DNS record to. Leave null to add the record yourself."
  type        = string
  default     = null
}

variable "region" {
  description = "AWS region."
  type        = string
  default     = "us-east-1"
}

variable "name" {
  description = "Prefix for resource names, and the name of the image repository."
  type        = string
  default     = "poker-crash"

  validation {
    condition     = can(regex("^[a-z0-9]+(-[a-z0-9]+)*$", var.name))
    error_message = "Use lowercase letters, digits and single hyphens."
  }
}

variable "instance_type" {
  description = "Instance type. It must be an Arm (Graviton) type, such as t4g.micro."
  type        = string
  default     = "t4g.micro"

  validation {
    condition     = can(regex("^[a-z]+[0-9]+g[a-z]*\\.", var.instance_type))
    error_message = "Use an Arm (Graviton) type, such as t4g.micro or t4g.small."
  }
}

variable "vpc_cidr" {
  description = "Address range of the new network. Only matters if you will peer it with another."
  type        = string
  default     = "10.42.0.0/24"
}

variable "tags" {
  description = "Extra tags for every resource."
  type        = map(string)
  default     = {}
}
