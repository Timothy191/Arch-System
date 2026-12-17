variable "aws_region" {
  type    = string
  default = "us-east-1"
}

variable "project" {
  type    = string
  default = "arch-system"
}

variable "vpc_cidr" {
  type    = string
  default = "10.0.0.0/16"
}

variable "kubernetes_version" {
  type        = string
  description = "EKS Kubernetes version for the control plane and node group"
  default     = "1.31"
}

variable "node_instance_types" {
  type        = list(string)
  description = "Instance types for the EKS managed node group"
  default     = ["m6i.large"]
}

variable "node_disk_size_gb" {
  type    = number
  default = 50
}

variable "node_desired_size" {
  type    = number
  default = 3
}

variable "node_min_size" {
  type    = number
  default = 3
}

variable "node_max_size" {
  type    = number
  default = 6
}

variable "domain_name" {
  type    = string
  default = "portal.example.com"
}