resource "aws_eks_cluster" "main" {
  name     = "${var.project}-eks"
  role_arn = aws_iam_role.eks_cluster.arn
  version  = var.kubernetes_version
  vpc_config {
    subnet_ids = aws_subnet.public[*].id
  }

  # The control plane alone schedules nothing. k8s manifests expect
  # replicas=3 and HPA minReplicas=3 (max 10 @ 70% CPU / 80% mem), so the
  # cluster needs managed worker nodes — see aws_eks_node_group.main below.
}

resource "aws_iam_role" "eks_cluster" {
  name = "${var.project}-eks-cluster-role"
  assume_role_policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Action    = "sts:AssumeRole"
      Effect    = "Allow"
      Principal = { Service = "eks.amazonaws.com" }
    }]
  })
}

# ── Worker nodes ──────────────────────────────────────────────────────────────
# Sizing rationale: portal pods request ~250m CPU / 512Mi and limit ~1 CPU /
# 1Gi each (infra/k8s/deployment.yaml). Three replicas plus kube-system
# daemonsets need ~4Gi allocatable per node; m6i.large (8 GiB) leaves headroom.
# min=3 satisfies HPA minReplicas=3; max=6 (~48 GiB allocatable) covers the
# HPA ceiling of 10 portal replicas plus cluster autoscaler scale-up.

data "aws_iam_policy_document" "eks_node_assume_role" {
  statement {
    actions = ["sts:AssumeRole"]
    principals {
      type        = "Service"
      identifiers = ["ec2.amazonaws.com"]
    }
  }
}

resource "aws_iam_role" "eks_node" {
  name               = "${var.project}-eks-node-role"
  assume_role_policy = data.aws_iam_policy_document.eks_node_assume_role.json
}

resource "aws_iam_role_policy_attachment" "eks_node_policies" {
  for_each = toset([
    "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy",
    "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy",
    "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly",
  ])
  role       = aws_iam_role.eks_node.name
  policy_arn = each.value
}

resource "aws_eks_node_group" "main" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "${var.project}-default"
  node_role_arn   = aws_iam_role.eks_node.arn
  subnet_ids      = aws_subnet.public[*].id
  instance_types  = var.node_instance_types
  disk_size       = var.node_disk_size_gb
  ami_type        = "AL2023_x86_64_STANDARD"

  scaling_config {
    desired_size = var.node_desired_size
    min_size     = var.node_min_size
    max_size     = var.node_max_size
  }

  update_config {
    max_unavailable = 1
  }

  labels = {
    "workload" = "portal"
  }

  tags = {
    Name = "${var.project}-eks-nodes"
  }

  # Cluster autoscaler (or a human) owns desired_size after creation;
  # terraform manages the group's existence and bounds only.
  lifecycle {
    ignore_changes = [scaling_config[0].desired_size]
  }

  depends_on = [
    aws_iam_role_policy_attachment.eks_node_policies,
  ]
}

# ── Core EKS addons ───────────────────────────────────────────────────────────
# Without these the node group is unusable: no CNI means pods never get IPs.

resource "aws_eks_addon" "vpc_cni" {
  cluster_name = aws_eks_cluster.main.name
  addon_name   = "vpc-cni"
}

resource "aws_eks_addon" "kube_proxy" {
  cluster_name = aws_eks_cluster.main.name
  addon_name   = "kube-proxy"
}

resource "aws_eks_addon" "coredns" {
  cluster_name = aws_eks_cluster.main.name
  addon_name   = "coredns"
  depends_on   = [aws_eks_node_group.main]
}
