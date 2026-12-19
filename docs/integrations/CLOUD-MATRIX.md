---
hero:
  eyebrow: INTEGRATIONS
  title: Cloud Integration Matrix
  tone: teal
  lead: Vendor support levels for Aether target runtimes.
---

| Vendor | Runtime | Level | Notes |
|--------|---------|-------|-------|
| AWS EKS | Kubernetes | **Supported** | kubeconfig + standard adapter |
| Google GKE | Kubernetes | **Supported** | See `examples/labs/` |
| Azure AKS | Kubernetes | **Supported** | See `examples/labs/` |
| OpenStack | KubeVirt/K8s | **Lab** | Tenant clusters via kubeconfig |
| Proxmox | KubeVirt | **Lab** | VM bridge networking manual |
| On-prem K8s | Kubernetes | **Supported** | Primary enterprise path |
| Local Podman | Podman | **Supported** | Dev and edge |

**Levels:** Supported = documented + tested paths · Lab = examples/labs only · Planned = roadmap

---

## Labs

- Repo: `examples/labs/`
- Docs: `docs/examples/labs/`

Each lab README lists prerequisites and honest limitations.

---

## Cloud-specific notes

### EKS / GKE / AKS

- Use `AETHER_NAMESPACE` or spec namespace override
- LoadBalancer Ingress annotations vary by cloud — set in spec `ingress` block
- GPU: device plugin must exist before KubeVirt/GPU workloads

### OpenStack

- Provide kubeconfig from Magnum or self-managed K8s
- Floating IPs are **not** migrated by Aether

### Proxmox

- KubeVirt on K8s atop Proxmox VMs is the supported path
- Direct Proxmox API integration: **Planned**

---

## Related

- [ROADMAP.md](../ROADMAP.md)
- [COST.md](../guides/operations/COST.md) — provider estimates

## Cloud views (Infrastructure > Cloud)

The dashboard's **Cloud** page and `GET /api/cluster/cloud` group each cluster's nodes by provider, region, zone, instance type, architecture, node pool and spot label, and its storage by provisioner. Everything comes from the cluster's own Kubernetes API (Node, Pod, StorageClass, PersistentVolume): no cloud credentials, no provider API, no prices.

| Shown | Read from |
|-------|-----------|
| Provider | `spec.providerID` scheme (`aws`, `gce`, `azure`, `openstack`, `vsphere`, `kubevirt`; `k3s`, `kind` and no ID show as on-prem / unknown); without an ID, `eks.amazonaws.com/nodegroup`, `cloud.google.com/gke-nodepool`, `kubernetes.azure.com/agentpool` |
| Region, zone, instance type, arch, OS | `topology.kubernetes.io/region`, `topology.kubernetes.io/zone`, `node.kubernetes.io/instance-type`, `kubernetes.io/arch`, `kubernetes.io/os` (the old `failure-domain.beta` and `beta.kubernetes.io` names are read too) |
| vCPU, memory, GPU | `status.allocatable` cpu and memory, `nvidia.com/gpu` capacity |
| Node pool | `eks.amazonaws.com/nodegroup`, `cloud.google.com/gke-nodepool`, `kubernetes.azure.com/agentpool`, `karpenter.sh/nodepool` |
| Spot / preemptible | `eks.amazonaws.com/capacityType=SPOT`, `karpenter.sh/capacity-type=spot`, `cloud.google.com/gke-spot`, `kubernetes.azure.com/scalesetpriority=spot`. A node without one is "not marked spot", never "on-demand" |
| Zone spread of workloads | each Pod's node zone, grouped by owner (a ReplicaSet maps to its Deployment) |
| Storage | PV `spec.csi.driver`, else the StorageClass provisioner |

A field the cluster does not publish stays empty ("no region label") instead of being guessed. Prices need a price catalogue or a billing API, which Aether does not have.
