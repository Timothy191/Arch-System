# Infrastructure Node Capacity

How Arch-System's deployable substrates map workload replicas to physical
or virtual nodes, and the capacity assumptions each one makes.

## Kubernetes / EKS (`infra/terraform` + `infra/k8s`)

The EKS control plane is defined in `infra/terraform/eks.tf`; worker nodes
are a managed node group in the same file.

| Setting        | Value                                | Rationale                                                                                                                                       |
| -------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Node group     | `arch-system-default`, AL2023 x86_64 | Managed node group, `update_config.max_unavailable=1` for rolling updates                                                                       |
| Instance type  | `m6i.large` (2 vCPU / 8 GiB)         | Portal pods limit ~1 CPU / 1 Gi each; 3 replicas + kube-system daemonsets need ~4 Gi allocatable per node                                       |
| Disk           | 50 GiB gp3                           | Image layers + logs headroom                                                                                                                    |
| Scaling        | min 3 / desired 3 / max 6            | min satisfies `deployment.yaml`/`rollout.yaml` `replicas: 3` and HPA `minReplicas: 3`; max 6 (~48 GiB allocatable) covers HPA `maxReplicas: 10` |
| Addons         | `vpc-cni`, `kube-proxy`, `coredns`   | Required — without the CNI addon pods never receive IPs                                                                                         |
| `desired_size` | `lifecycle.ignore_changes`           | Cluster autoscaler (or an operator) owns desired count after creation; Terraform manages bounds only                                            |

**Known gap:** the HPA scales pods, not nodes. There is no cluster
autoscaler, Karpenter, or `ClusterPolicy` defined in the repo — if the HPA
pushes toward 10 replicas on a 3-node group, pods will sit `Pending` until
nodes are added manually or an autoscaler is installed. Recommended
follow-up: deploy `kubernetes/autoscaler/cluster-autoscaler` against this
node group, or adopt Karpenter.

## Docker Swarm (`infra/docker/swarm/`)

| Service  | Replicas              | Placement                               |
| -------- | --------------------- | --------------------------------------- |
| `portal` | 2 (`PORTAL_REPLICAS`) | any node                                |
| `caddy`  | 2 (`CADDY_REPLICAS`)  | any node                                |
| `redis`  | 1                     | manager-pinned (`node.role == manager`) |

- **Minimum for the design to mean anything: 2 nodes** (1 manager + 1
  worker). On a single-node swarm all replicas co-locate — it runs, but
  one node loss takes down the entire stack.
- `deploy-swarm.sh` `preflight_swarm` warns (does not block) when fewer
  than 2 nodes are Ready, since single-node installs are valid for
  dev/staging.
- Rollouts use `update_config.order: start-first` with
  `max_failure_ratio: 0.2`, so portal/caddy updates keep serving capacity.

## Vercel (`vercel.json`) — production today

Serverless, single region `dub1`. There is no node count to provision;
concurrency is governed by Vercel fluid compute. The K8s and Swarm
substrates are alternate/aspirational deployments — the node-capacity work
above only matters if one of them is stood up for real.
