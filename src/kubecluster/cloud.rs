// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

//! Cloud placement inventory derived only from Kubernetes metadata.
//!
//! Everything here is read from objects each cluster's API already serves
//! (Node, Pod, StorageClass, PersistentVolume). No cloud-provider credential,
//! API, price or billing source is involved: the provider is inferred from
//! `spec.providerID` and well-known node labels, so a field that the cluster
//! does not publish stays empty instead of being guessed.

use k8s_openapi::api::core::v1::{Node, Pod};
use kube::api::{Api, ListParams};
use kube::Client;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

pub const SOURCE_NODE_METADATA: &str = "kubernetes-node-metadata";
pub const SOURCE_DEMO: &str = "demo";

pub const LABEL_INSTANCE_TYPE: &str = "node.kubernetes.io/instance-type";
pub const LABEL_REGION: &str = "topology.kubernetes.io/region";
pub const LABEL_ZONE: &str = "topology.kubernetes.io/zone";
pub const LABEL_ARCH: &str = "kubernetes.io/arch";
pub const LABEL_OS: &str = "kubernetes.io/os";

/// Node-pool labels, first match wins.
const POOL_LABELS: &[&str] = &[
    "eks.amazonaws.com/nodegroup",
    "cloud.google.com/gke-nodepool",
    "kubernetes.azure.com/agentpool",
    "karpenter.sh/nodepool",
    "karpenter.sh/provisioner-name",
];

/// Maximum workloads sent per cluster (largest first); keeps the payload bounded.
const MAX_WORKLOADS: usize = 300;

/// Cloud provider as far as node metadata can tell.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Provider {
    Aws,
    Gcp,
    Azure,
    Openstack,
    Vsphere,
    Kubevirt,
    OtherCloud,
    OnPrem,
}

impl Provider {
    pub fn id(self) -> &'static str {
        match self {
            Provider::Aws => "aws",
            Provider::Gcp => "gcp",
            Provider::Azure => "azure",
            Provider::Openstack => "openstack",
            Provider::Vsphere => "vsphere",
            Provider::Kubevirt => "kubevirt",
            Provider::OtherCloud => "other",
            Provider::OnPrem => "onprem",
        }
    }
}

/// Provider from `spec.providerID` (`aws:///us-east-1a/i-0abc`), then from
/// provider-specific labels. Returns the provider and the raw scheme, if any.
pub fn derive_provider(
    provider_id: Option<&str>,
    labels: &BTreeMap<String, String>,
) -> (Provider, Option<String>) {
    let scheme = provider_id
        .and_then(|p| p.split_once("://"))
        .map(|(s, _)| s.trim().to_ascii_lowercase())
        .filter(|s| !s.is_empty());
    if let Some(s) = scheme.as_deref() {
        let p = match s {
            "aws" => Some(Provider::Aws),
            "gce" => Some(Provider::Gcp),
            "azure" => Some(Provider::Azure),
            "openstack" => Some(Provider::Openstack),
            "vsphere" => Some(Provider::Vsphere),
            "kubevirt" => Some(Provider::Kubevirt),
            // Distributions and local runtimes: no cloud.
            "k3s" | "kind" | "k3d" | "minikube" | "docker" | "rke2" | "talos" | "static" => {
                Some(Provider::OnPrem)
            }
            _ => None,
        };
        if let Some(p) = p {
            return (p, scheme);
        }
        // Another scheme (digitalocean, hcloud, oci, ...): a cloud, but not one we name.
        return (Provider::OtherCloud, scheme);
    }
    // No providerID: fall back to labels that only managed services set.
    let has = |k: &str| labels.contains_key(k);
    let p = if has("eks.amazonaws.com/nodegroup") || has("eks.amazonaws.com/capacityType") {
        Provider::Aws
    } else if has("cloud.google.com/gke-nodepool") {
        Provider::Gcp
    } else if has("kubernetes.azure.com/agentpool") {
        Provider::Azure
    } else {
        Provider::OnPrem
    };
    (p, None)
}

/// Spot or preemptible, from the labels the managed services set. This is a
/// positive signal only: a node without one is "not marked spot".
pub fn derive_spot(labels: &BTreeMap<String, String>) -> bool {
    let eq = |k: &str, v: &str| labels.get(k).is_some_and(|x| x.eq_ignore_ascii_case(v));
    eq("eks.amazonaws.com/capacityType", "SPOT")
        || eq("karpenter.sh/capacity-type", "spot")
        || eq("cloud.google.com/gke-spot", "true")
        || eq("cloud.google.com/gke-preemptible", "true")
        || eq("kubernetes.azure.com/scalesetpriority", "spot")
}

pub fn derive_pool(labels: &BTreeMap<String, String>) -> Option<String> {
    POOL_LABELS
        .iter()
        .find_map(|k| labels.get(*k))
        .filter(|v| !v.is_empty())
        .cloned()
}

/// CPU quantity to cores (`"250m"` -> 0.25, `"4"` -> 4).
pub fn parse_cpu_cores(q: &str) -> f64 {
    let q = q.trim();
    if let Some(v) = q.strip_suffix('m') {
        return v.parse::<f64>().map(|x| x / 1000.0).unwrap_or(0.0);
    }
    if let Some(v) = q.strip_suffix('n') {
        return v.parse::<f64>().map(|x| x / 1e9).unwrap_or(0.0);
    }
    q.parse::<f64>().unwrap_or(0.0)
}

/// Memory quantity to GiB (`"16Gi"`, `"512Mi"`, `"16000000Ki"`, `"1G"`, plain bytes).
pub fn parse_mem_gib(q: &str) -> f64 {
    let q = q.trim();
    const GI: f64 = 1024.0 * 1024.0 * 1024.0;
    let units: &[(&str, f64)] = &[
        ("Ei", GI * 1024.0 * 1024.0 * 1024.0),
        ("Pi", GI * 1024.0 * 1024.0),
        ("Ti", GI * 1024.0),
        ("Gi", GI),
        ("Mi", 1024.0 * 1024.0),
        ("Ki", 1024.0),
        ("T", 1e12),
        ("G", 1e9),
        ("M", 1e6),
        ("K", 1e3),
        ("k", 1e3),
    ];
    for (suffix, bytes) in units {
        if let Some(v) = q.strip_suffix(suffix) {
            return v.parse::<f64>().map(|x| x * bytes / GI).unwrap_or(0.0);
        }
    }
    q.parse::<f64>().map(|x| x / GI).unwrap_or(0.0)
}

fn round2(v: f64) -> f64 {
    (v * 100.0).round() / 100.0
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct CloudNode {
    pub name: String,
    /// `aws|gcp|azure|openstack|vsphere|kubevirt|other|onprem`
    pub provider: String,
    /// Raw providerID scheme (`gce`, `k3s`, `digitalocean`, ...), when set.
    pub provider_scheme: Option<String>,
    pub instance_type: Option<String>,
    pub region: Option<String>,
    pub zone: Option<String>,
    pub arch: Option<String>,
    pub os: Option<String>,
    pub pool: Option<String>,
    pub spot: bool,
    pub ready: bool,
    pub cpu_capacity: f64,
    pub cpu_allocatable: f64,
    pub mem_allocatable_gib: f64,
    pub gpu: u32,
    /// Sum of container requests of pods scheduled here (not Succeeded/Failed).
    pub cpu_requested: f64,
    pub mem_requested_gib: f64,
    pub pods: u32,
}

/// Build a [`CloudNode`] from a Node object. Requests are filled in later.
pub fn derive_node(node: &Node) -> CloudNode {
    let labels: BTreeMap<String, String> = node
        .metadata
        .labels
        .clone()
        .unwrap_or_default()
        .into_iter()
        .collect();
    let spec_pid = node.spec.as_ref().and_then(|s| s.provider_id.as_deref());
    let (provider, scheme) = derive_provider(spec_pid, &labels);
    let status = node.status.as_ref();
    let alloc = status.and_then(|s| s.allocatable.as_ref());
    let cap = status.and_then(|s| s.capacity.as_ref());
    let q =
        |m: Option<&BTreeMap<String, k8s_openapi::apimachinery::pkg::api::resource::Quantity>>,
         k: &str| m.and_then(|m| m.get(k)).map(|q| q.0.clone());
    let gpu = q(cap, "nvidia.com/gpu")
        .or_else(|| q(alloc, "nvidia.com/gpu"))
        .and_then(|v| v.trim().parse::<u32>().ok())
        .unwrap_or(0);
    let ready = status
        .and_then(|s| s.conditions.as_ref())
        .map(|cs| cs.iter().any(|c| c.type_ == "Ready" && c.status == "True"))
        .unwrap_or(false);
    // Legacy `failure-domain.beta.kubernetes.io/*` labels are still set by old clusters.
    let label = |k: &str, legacy: &str| {
        labels
            .get(k)
            .or_else(|| labels.get(legacy))
            .filter(|v| !v.is_empty())
            .cloned()
    };
    CloudNode {
        name: node.metadata.name.clone().unwrap_or_default(),
        provider: provider.id().to_string(),
        provider_scheme: scheme,
        instance_type: label(LABEL_INSTANCE_TYPE, "beta.kubernetes.io/instance-type"),
        region: label(LABEL_REGION, "failure-domain.beta.kubernetes.io/region"),
        zone: label(LABEL_ZONE, "failure-domain.beta.kubernetes.io/zone"),
        arch: label(LABEL_ARCH, "beta.kubernetes.io/arch"),
        os: label(LABEL_OS, "beta.kubernetes.io/os"),
        pool: derive_pool(&labels),
        spot: derive_spot(&labels),
        ready,
        cpu_capacity: round2(q(cap, "cpu").map(|v| parse_cpu_cores(&v)).unwrap_or(0.0)),
        cpu_allocatable: round2(q(alloc, "cpu").map(|v| parse_cpu_cores(&v)).unwrap_or(0.0)),
        mem_allocatable_gib: round2(q(alloc, "memory").map(|v| parse_mem_gib(&v)).unwrap_or(0.0)),
        gpu,
        cpu_requested: 0.0,
        mem_requested_gib: 0.0,
        pods: 0,
    }
}

/// Where one workload's pods run.
#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct WorkloadSpread {
    pub namespace: String,
    pub kind: String,
    pub name: String,
    pub pods: u32,
    /// Pods per zone label.
    pub zones: BTreeMap<String, u32>,
    /// Pods on nodes with no zone label.
    pub unzoned: u32,
    /// Two or more pods, every one in the same zone, and the cluster has more than one zone.
    pub single_zone: bool,
}

/// Owner of a pod: a ReplicaSet maps back to its Deployment by dropping the hash suffix.
pub fn pod_owner(pod: &Pod) -> Option<(String, String)> {
    let owner = pod
        .metadata
        .owner_references
        .as_ref()?
        .iter()
        .find(|o| o.controller.unwrap_or(false))
        .or_else(|| pod.metadata.owner_references.as_ref()?.first())?;
    if owner.kind == "ReplicaSet" {
        if let Some((base, _hash)) = owner.name.rsplit_once('-') {
            return Some(("Deployment".to_string(), base.to_string()));
        }
    }
    Some((owner.kind.clone(), owner.name.clone()))
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct StorageUse {
    pub provisioner: String,
    pub storage_classes: u32,
    pub volumes: u32,
    pub capacity_gib: f64,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct PoolUse {
    pub pool: String,
    pub provider: String,
    pub nodes: u32,
    pub spot_nodes: u32,
    pub cpu_allocatable: f64,
    pub cpu_requested: f64,
    pub mem_allocatable_gib: f64,
    pub mem_requested_gib: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ClusterCloud {
    pub cluster: String,
    pub reachable: bool,
    /// Provider of most nodes; `mixed` when no provider has a majority.
    pub provider: String,
    pub nodes: Vec<CloudNode>,
    pub workloads: Vec<WorkloadSpread>,
    pub storage: Vec<StorageUse>,
    pub pools: Vec<PoolUse>,
    /// What could not be read (RBAC, timeouts); never hides a missing field.
    pub notes: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CloudInventory {
    /// `kubernetes-node-metadata` or `demo`.
    pub source: String,
    pub generated_at: String,
    pub clusters: Vec<ClusterCloud>,
}

/// Dominant provider of a node list (`mixed` without a strict majority, `none` when empty).
pub fn dominant_provider(nodes: &[CloudNode]) -> String {
    let mut counts: BTreeMap<&str, usize> = BTreeMap::new();
    for n in nodes {
        *counts.entry(n.provider.as_str()).or_default() += 1;
    }
    match counts.iter().max_by_key(|(_, c)| **c) {
        None => "none".to_string(),
        Some((p, c)) if *c * 2 > nodes.len() => (*p).to_string(),
        Some(_) if counts.len() == 1 => counts.keys().next().unwrap().to_string(),
        Some(_) => "mixed".to_string(),
    }
}

/// Fold pods into node requests and per-workload zone spread.
pub fn place_pods(nodes: &mut [CloudNode], pods: &[Pod]) -> Vec<WorkloadSpread> {
    let index: BTreeMap<String, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.name.clone(), i))
        .collect();
    let zones_in_cluster: BTreeSet<&str> = nodes.iter().filter_map(|n| n.zone.as_deref()).collect();
    let multi_zone = zones_in_cluster.len() > 1;
    let mut spreads: BTreeMap<(String, String, String), WorkloadSpread> = BTreeMap::new();
    let mut requests: Vec<(usize, f64, f64)> = Vec::new();

    for pod in pods {
        let phase = pod.status.as_ref().and_then(|s| s.phase.as_deref());
        if matches!(phase, Some("Succeeded") | Some("Failed")) {
            continue;
        }
        let Some(node_name) = pod.spec.as_ref().and_then(|s| s.node_name.as_deref()) else {
            continue;
        };
        let Some(&ni) = index.get(node_name) else {
            continue;
        };
        let (mut cpu, mut mem) = (0.0, 0.0);
        if let Some(spec) = pod.spec.as_ref() {
            for c in &spec.containers {
                if let Some(r) = c.resources.as_ref().and_then(|r| r.requests.as_ref()) {
                    cpu += r.get("cpu").map(|q| parse_cpu_cores(&q.0)).unwrap_or(0.0);
                    mem += r.get("memory").map(|q| parse_mem_gib(&q.0)).unwrap_or(0.0);
                }
            }
        }
        requests.push((ni, cpu, mem));
        let ns = pod.metadata.namespace.clone().unwrap_or_default();
        let (kind, name) = pod_owner(pod).unwrap_or_else(|| {
            (
                "Pod".to_string(),
                pod.metadata.name.clone().unwrap_or_default(),
            )
        });
        let entry = spreads
            .entry((ns.clone(), kind.clone(), name.clone()))
            .or_insert_with(|| WorkloadSpread {
                namespace: ns,
                kind,
                name,
                pods: 0,
                zones: BTreeMap::new(),
                unzoned: 0,
                single_zone: false,
            });
        entry.pods += 1;
        match nodes[ni].zone.clone() {
            Some(z) => *entry.zones.entry(z).or_default() += 1,
            None => entry.unzoned += 1,
        }
    }
    for (ni, cpu, mem) in requests {
        let n = &mut nodes[ni];
        n.pods += 1;
        n.cpu_requested += cpu;
        n.mem_requested_gib += mem;
    }
    for n in nodes.iter_mut() {
        n.cpu_requested = round2(n.cpu_requested);
        n.mem_requested_gib = round2(n.mem_requested_gib);
    }
    let mut out: Vec<WorkloadSpread> = spreads.into_values().collect();
    for w in &mut out {
        // DaemonSets and Jobs are not replicas to spread; a bare Pod is one copy.
        let spreadable = matches!(w.kind.as_str(), "Deployment" | "StatefulSet" | "ReplicaSet");
        w.single_zone =
            multi_zone && spreadable && w.pods >= 2 && w.unzoned == 0 && w.zones.len() == 1;
    }
    out.sort_by(|a, b| {
        b.single_zone
            .cmp(&a.single_zone)
            .then(b.pods.cmp(&a.pods))
            .then(a.namespace.cmp(&b.namespace))
            .then(a.name.cmp(&b.name))
    });
    out.truncate(MAX_WORKLOADS);
    out
}

/// Node pools with allocatable against requested, largest first.
pub fn pool_usage(nodes: &[CloudNode]) -> Vec<PoolUse> {
    let mut map: BTreeMap<String, PoolUse> = BTreeMap::new();
    for n in nodes {
        let key = n
            .pool
            .clone()
            .unwrap_or_else(|| "(no pool label)".to_string());
        let p = map.entry(key.clone()).or_insert_with(|| PoolUse {
            pool: key,
            provider: n.provider.clone(),
            nodes: 0,
            spot_nodes: 0,
            cpu_allocatable: 0.0,
            cpu_requested: 0.0,
            mem_allocatable_gib: 0.0,
            mem_requested_gib: 0.0,
        });
        p.nodes += 1;
        p.spot_nodes += u32::from(n.spot);
        p.cpu_allocatable += n.cpu_allocatable;
        p.cpu_requested += n.cpu_requested;
        p.mem_allocatable_gib += n.mem_allocatable_gib;
        p.mem_requested_gib += n.mem_requested_gib;
    }
    let mut v: Vec<PoolUse> = map.into_values().collect();
    for p in &mut v {
        p.cpu_allocatable = round2(p.cpu_allocatable);
        p.cpu_requested = round2(p.cpu_requested);
        p.mem_allocatable_gib = round2(p.mem_allocatable_gib);
        p.mem_requested_gib = round2(p.mem_requested_gib);
    }
    v.sort_by(|a, b| b.nodes.cmp(&a.nodes).then(a.pool.cmp(&b.pool)));
    v
}

async fn storage_for_client(client: &Client, notes: &mut Vec<String>) -> Vec<StorageUse> {
    use k8s_openapi::api::core::v1::PersistentVolume;
    use k8s_openapi::api::storage::v1::StorageClass;
    let mut class_prov: BTreeMap<String, String> = BTreeMap::new();
    match Api::<StorageClass>::all(client.clone())
        .list(&ListParams::default())
        .await
    {
        Ok(l) => {
            for sc in l.items {
                class_prov.insert(sc.metadata.name.unwrap_or_default(), sc.provisioner);
            }
        }
        Err(e) => notes.push(format!("storage classes not readable: {e}")),
    }
    let mut out: BTreeMap<String, StorageUse> = BTreeMap::new();
    for prov in class_prov.values() {
        out.entry(prov.clone()).or_insert_with(|| StorageUse {
            provisioner: prov.clone(),
            storage_classes: 0,
            volumes: 0,
            capacity_gib: 0.0,
        });
    }
    for prov in class_prov.values() {
        if let Some(s) = out.get_mut(prov) {
            s.storage_classes += 1;
        }
    }
    match Api::<PersistentVolume>::all(client.clone())
        .list(&ListParams::default())
        .await
    {
        Ok(l) => {
            for pv in l.items {
                let spec = pv.spec.unwrap_or_default();
                let prov = spec
                    .csi
                    .as_ref()
                    .map(|c| c.driver.clone())
                    .or_else(|| {
                        spec.storage_class_name
                            .as_ref()
                            .and_then(|c| class_prov.get(c).cloned())
                    })
                    .unwrap_or_else(|| "unknown".to_string());
                let gib = spec
                    .capacity
                    .as_ref()
                    .and_then(|c| c.get("storage"))
                    .map(|q| parse_mem_gib(&q.0))
                    .unwrap_or(0.0);
                let e = out.entry(prov.clone()).or_insert_with(|| StorageUse {
                    provisioner: prov,
                    storage_classes: 0,
                    volumes: 0,
                    capacity_gib: 0.0,
                });
                e.volumes += 1;
                e.capacity_gib += gib;
            }
        }
        Err(e) => notes.push(format!("persistent volumes not readable: {e}")),
    }
    let mut v: Vec<StorageUse> = out.into_values().collect();
    for s in &mut v {
        s.capacity_gib = round2(s.capacity_gib);
    }
    v.sort_by(|a, b| {
        b.volumes
            .cmp(&a.volumes)
            .then(a.provisioner.cmp(&b.provisioner))
    });
    v
}

/// Read one cluster. A failed node list marks the cluster unreachable; other
/// failures are recorded in `notes` and leave that part empty.
pub async fn cluster_cloud(client: &Client, name: &str) -> ClusterCloud {
    let mut notes = Vec::new();
    let mut nodes: Vec<CloudNode> = match Api::<Node>::all(client.clone())
        .list(&ListParams::default())
        .await
    {
        Ok(l) => l.items.iter().map(derive_node).collect(),
        Err(e) => {
            return ClusterCloud {
                cluster: name.to_string(),
                reachable: false,
                provider: "none".into(),
                nodes: vec![],
                workloads: vec![],
                storage: vec![],
                pools: vec![],
                notes: vec![format!("nodes not readable: {e}")],
            }
        }
    };
    nodes.sort_by(|a, b| a.name.cmp(&b.name));
    let workloads = match Api::<Pod>::all(client.clone())
        .list(&ListParams::default())
        .await
    {
        Ok(l) => place_pods(&mut nodes, &l.items),
        Err(e) => {
            notes.push(format!("pods not readable: {e}"));
            vec![]
        }
    };
    let storage = storage_for_client(client, &mut notes).await;
    let pools = pool_usage(&nodes);
    ClusterCloud {
        cluster: name.to_string(),
        reachable: true,
        provider: dominant_provider(&nodes),
        nodes,
        workloads,
        storage,
        pools,
        notes,
    }
}

/// Inventory of every kubeconfig context (or the in-cluster client).
pub async fn cloud_inventory(only: Option<&str>) -> CloudInventory {
    let mut clusters = Vec::new();
    let listed = super::list_clusters().await.unwrap_or_default();
    for c in listed.iter().filter(|c| only.is_none_or(|o| o == c.name)) {
        if !c.reachable {
            clusters.push(ClusterCloud {
                cluster: c.name.clone(),
                reachable: false,
                provider: "none".into(),
                nodes: vec![],
                workloads: vec![],
                storage: vec![],
                pools: vec![],
                notes: vec!["cluster not reachable".into()],
            });
            continue;
        }
        match super::client_for_cluster(&c.name).await {
            Ok(client) => clusters.push(cluster_cloud(&client, &c.name).await),
            Err(e) => clusters.push(ClusterCloud {
                cluster: c.name.clone(),
                reachable: false,
                provider: "none".into(),
                nodes: vec![],
                workloads: vec![],
                storage: vec![],
                pools: vec![],
                notes: vec![format!("client unavailable: {e}")],
            }),
        }
    }
    if listed.is_empty() {
        if let Ok(client) = Client::try_default().await {
            let name = super::default_in_cluster_label();
            clusters.push(cluster_cloud(&client, &name).await);
        }
    }
    CloudInventory {
        source: SOURCE_NODE_METADATA.to_string(),
        generated_at: crate::resources::now_rfc3339(),
        clusters,
    }
}

// ---------------------------------------------------------------- demo fleet

#[allow(clippy::too_many_arguments)]
fn demo_node(
    name: &str,
    provider: Provider,
    scheme: &str,
    itype: &str,
    region: Option<&str>,
    zone: Option<&str>,
    pool: Option<&str>,
    spot: bool,
    (arch, cpu, mem, gpu): (&str, f64, f64, u32),
) -> CloudNode {
    CloudNode {
        name: name.into(),
        provider: provider.id().into(),
        provider_scheme: Some(scheme.into()).filter(|s: &String| !s.is_empty()),
        instance_type: Some(itype.into()).filter(|s: &String| !s.is_empty()),
        region: region.map(Into::into),
        zone: zone.map(Into::into),
        arch: Some(arch.into()),
        os: Some("linux".into()),
        pool: pool.map(Into::into),
        spot,
        ready: true,
        cpu_capacity: cpu,
        cpu_allocatable: round2(cpu * 0.94),
        mem_allocatable_gib: round2(mem * 0.9),
        gpu,
        cpu_requested: 0.0,
        mem_requested_gib: 0.0,
        pods: 0,
    }
}

/// Deterministic multi-provider fleet for demos and tests. Not read from any
/// cluster; the API marks it `source: "demo"`.
#[allow(clippy::type_complexity)]
pub fn demo_inventory() -> CloudInventory {
    let mut clusters = Vec::new();
    let mut add = |name: &str,
                   mut nodes: Vec<CloudNode>,
                   deploys: &[(&str, &str, &[(usize, u32)])],
                   storage: Vec<StorageUse>| {
        // Requests: a fixed share of allocatable per node, rising with the node's index.
        for (i, n) in nodes.iter_mut().enumerate() {
            let share = 0.35 + 0.1 * ((i % 4) as f64);
            n.cpu_requested = round2(n.cpu_allocatable * share);
            n.mem_requested_gib = round2(n.mem_allocatable_gib * (share - 0.05));
        }
        let mut spreads = Vec::new();
        let zones: BTreeSet<String> = nodes.iter().filter_map(|n| n.zone.clone()).collect();
        for (ns, wl, placement) in deploys {
            let mut w = WorkloadSpread {
                namespace: (*ns).into(),
                kind: "Deployment".into(),
                name: (*wl).into(),
                pods: 0,
                zones: BTreeMap::new(),
                unzoned: 0,
                single_zone: false,
            };
            for (node_idx, count) in placement.iter() {
                w.pods += count;
                nodes[*node_idx].pods += count;
                match nodes[*node_idx].zone.clone() {
                    Some(z) => *w.zones.entry(z).or_default() += count,
                    None => w.unzoned += count,
                }
            }
            w.single_zone = zones.len() > 1 && w.pods >= 2 && w.unzoned == 0 && w.zones.len() == 1;
            spreads.push(w);
        }
        spreads.sort_by(|a, b| {
            b.single_zone
                .cmp(&a.single_zone)
                .then(b.pods.cmp(&a.pods))
                .then(a.name.cmp(&b.name))
        });
        clusters.push(ClusterCloud {
            cluster: name.into(),
            reachable: true,
            provider: dominant_provider(&nodes),
            pools: pool_usage(&nodes),
            nodes,
            workloads: spreads,
            storage,
            notes: vec![],
        });
    };
    let st = |p: &str, c: u32, v: u32, g: f64| StorageUse {
        provisioner: p.into(),
        storage_classes: c,
        volumes: v,
        capacity_gib: g,
    };
    let x86 = |c: f64, m: f64| ("amd64", c, m, 0u32);

    // AWS EKS, three zones in us-east-1, mixed on-demand and spot pools.
    let eks = |i: usize, z: &str, t: &str, pool: &str, spot: bool, shape: (&str, f64, f64, u32)| {
        demo_node(
            &format!("ip-10-0-{i}-12.ec2.internal"),
            Provider::Aws,
            "aws",
            t,
            Some("us-east-1"),
            Some(z),
            Some(pool),
            spot,
            shape,
        )
    };
    add(
        "eks-prod-use1",
        vec![
            eks(
                1,
                "us-east-1a",
                "m6i.2xlarge",
                "general",
                false,
                x86(8.0, 32.0),
            ),
            eks(
                2,
                "us-east-1b",
                "m6i.2xlarge",
                "general",
                false,
                x86(8.0, 32.0),
            ),
            eks(
                3,
                "us-east-1c",
                "m6i.2xlarge",
                "general",
                false,
                x86(8.0, 32.0),
            ),
            eks(
                4,
                "us-east-1a",
                "c6g.4xlarge",
                "batch-spot",
                true,
                ("arm64", 16.0, 32.0, 0),
            ),
            eks(
                5,
                "us-east-1b",
                "c6g.4xlarge",
                "batch-spot",
                true,
                ("arm64", 16.0, 32.0, 0),
            ),
            eks(
                6,
                "us-east-1c",
                "g5.2xlarge",
                "gpu",
                false,
                ("amd64", 8.0, 32.0, 1),
            ),
        ],
        &[
            ("shop", "checkout", &[(0, 1), (1, 1), (2, 1)]),
            ("shop", "catalog", &[(0, 2), (1, 2)]),
            ("data", "ingest-batch", &[(3, 2), (4, 2)]),
            ("ml", "embedder", &[(5, 1)]),
        ],
        vec![
            st("ebs.csi.aws.com", 2, 14, 2048.0),
            st("efs.csi.aws.com", 1, 3, 600.0),
        ],
    );
    // AWS EKS in a second region, one zone only (single-zone workloads).
    add(
        "eks-dr-usw2",
        vec![
            eks(
                7,
                "us-west-2a",
                "m6i.xlarge",
                "general",
                false,
                x86(4.0, 16.0),
            ),
            eks(
                8,
                "us-west-2a",
                "m6i.xlarge",
                "general",
                false,
                x86(4.0, 16.0),
            ),
        ],
        &[("shop", "checkout-standby", &[(0, 1), (1, 1)])],
        vec![st("ebs.csi.aws.com", 1, 4, 400.0)],
    );
    // GCP GKE, two zones, a spot pool.
    let gke = |i: usize, z: &str, pool: &str, spot: bool, t: &str, shape: (&str, f64, f64, u32)| {
        demo_node(
            &format!("gke-prod-{pool}-{i:04x}"),
            Provider::Gcp,
            "gce",
            t,
            Some("europe-west4"),
            Some(z),
            Some(pool),
            spot,
            shape,
        )
    };
    add(
        "gke-prod-euw4",
        vec![
            gke(
                1,
                "europe-west4-a",
                "default-pool",
                false,
                "n2-standard-8",
                x86(8.0, 32.0),
            ),
            gke(
                2,
                "europe-west4-b",
                "default-pool",
                false,
                "n2-standard-8",
                x86(8.0, 32.0),
            ),
            gke(
                3,
                "europe-west4-a",
                "spot-pool",
                true,
                "e2-standard-4",
                x86(4.0, 16.0),
            ),
            gke(
                4,
                "europe-west4-b",
                "spot-pool",
                true,
                "e2-standard-4",
                x86(4.0, 16.0),
            ),
        ],
        &[
            ("shop", "web", &[(0, 2), (1, 2)]),
            ("jobs", "report-builder", &[(2, 3)]),
        ],
        vec![st("pd.csi.storage.gke.io", 3, 9, 900.0)],
    );
    // Azure AKS.
    let aks = |i: usize,
               z: Option<&str>,
               pool: &str,
               spot: bool,
               t: &str,
               shape: (&str, f64, f64, u32)| {
        demo_node(
            &format!("aks-{pool}-{i:08}-vmss00000{i}"),
            Provider::Azure,
            "azure",
            t,
            Some("westeurope"),
            z,
            Some(pool),
            spot,
            shape,
        )
    };
    add(
        "aks-prod-weu",
        vec![
            aks(
                1,
                Some("westeurope-1"),
                "system",
                false,
                "Standard_D4s_v5",
                x86(4.0, 16.0),
            ),
            aks(
                2,
                Some("westeurope-2"),
                "system",
                false,
                "Standard_D4s_v5",
                x86(4.0, 16.0),
            ),
            aks(
                3,
                Some("westeurope-3"),
                "user",
                false,
                "Standard_D8s_v5",
                x86(8.0, 32.0),
            ),
            aks(
                4,
                Some("westeurope-3"),
                "userspot",
                true,
                "Standard_D8s_v5",
                x86(8.0, 32.0),
            ),
        ],
        &[
            ("billing", "invoicer", &[(0, 1), (1, 1), (2, 1)]),
            ("billing", "reconciler", &[(2, 2)]),
        ],
        vec![
            st("disk.csi.azure.com", 2, 6, 640.0),
            st("file.csi.azure.com", 1, 1, 100.0),
        ],
    );
    // OpenStack tenant cluster, no region label on one node.
    let os = |i: usize, z: &str, region: Option<&str>| {
        demo_node(
            &format!("os-k8s-worker-{i}"),
            Provider::Openstack,
            "openstack",
            "m1.large",
            region,
            Some(z),
            None,
            false,
            x86(4.0, 8.0),
        )
    };
    add(
        "openstack-lab",
        vec![
            os(1, "nova", Some("RegionOne")),
            os(2, "nova", Some("RegionOne")),
            os(3, "nova", None),
        ],
        &[("lab", "grafana", &[(0, 1), (1, 1)])],
        vec![st("cinder.csi.openstack.org", 1, 3, 150.0)],
    );
    // vSphere on-prem datacentre.
    let vs = |i: usize, z: &str| {
        demo_node(
            &format!("vsphere-w{i}"),
            Provider::Vsphere,
            "vsphere",
            "",
            Some("dc-frankfurt"),
            Some(z),
            None,
            false,
            x86(8.0, 32.0),
        )
    };
    add(
        "vsphere-fra",
        vec![vs(1, "cluster-a"), vs(2, "cluster-b"), vs(3, "cluster-a")],
        &[("erp", "erp-app", &[(0, 1), (1, 1), (2, 1)])],
        vec![st("csi.vsphere.vmware.com", 2, 8, 1200.0)],
    );
    // On-prem bare metal / k3s: no labels at all.
    add(
        "edge-k3s",
        vec![
            demo_node(
                "edge-01",
                Provider::OnPrem,
                "k3s",
                "",
                None,
                None,
                None,
                false,
                ("arm64", 4.0, 8.0, 0),
            ),
            demo_node(
                "edge-02",
                Provider::OnPrem,
                "k3s",
                "",
                None,
                None,
                None,
                false,
                ("arm64", 4.0, 8.0, 0),
            ),
        ],
        &[("edge", "sensor-gw", &[(0, 1), (1, 1)])],
        vec![st("rancher.io/local-path", 1, 2, 40.0)],
    );
    CloudInventory {
        source: SOURCE_DEMO.to_string(),
        generated_at: "2026-01-01T00:00:00Z".to_string(),
        clusters,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use k8s_openapi::api::core::v1::{Container, ResourceRequirements};
    use k8s_openapi::api::core::v1::{NodeSpec, NodeStatus, PodSpec, PodStatus};
    use k8s_openapi::apimachinery::pkg::api::resource::Quantity;
    use k8s_openapi::apimachinery::pkg::apis::meta::v1::{ObjectMeta, OwnerReference};

    fn labels(pairs: &[(&str, &str)]) -> BTreeMap<String, String> {
        pairs
            .iter()
            .map(|(k, v)| (k.to_string(), v.to_string()))
            .collect()
    }

    #[test]
    fn provider_from_provider_id_prefix() {
        let none = BTreeMap::new();
        let p = |id| derive_provider(Some(id), &none).0;
        assert_eq!(p("aws:///us-east-1a/i-0abc"), Provider::Aws);
        assert_eq!(p("gce://proj/europe-west4-a/gke-1"), Provider::Gcp);
        assert_eq!(p("azure:///subscriptions/x/vmss/0"), Provider::Azure);
        assert_eq!(p("openstack:///uuid"), Provider::Openstack);
        assert_eq!(p("vsphere://4237"), Provider::Vsphere);
        assert_eq!(p("kubevirt://vm-1"), Provider::Kubevirt);
        assert_eq!(p("k3s://edge-01"), Provider::OnPrem);
        assert_eq!(p("kind://docker/kind/kind-control-plane"), Provider::OnPrem);
        let (other, scheme) = derive_provider(Some("digitalocean://123"), &none);
        assert_eq!(other, Provider::OtherCloud);
        assert_eq!(scheme.as_deref(), Some("digitalocean"));
    }

    #[test]
    fn provider_falls_back_to_labels_then_onprem() {
        let none: Option<&str> = None;
        assert_eq!(
            derive_provider(none, &labels(&[("eks.amazonaws.com/nodegroup", "g")])).0,
            Provider::Aws
        );
        assert_eq!(
            derive_provider(Some(""), &labels(&[("cloud.google.com/gke-nodepool", "p")])).0,
            Provider::Gcp
        );
        assert_eq!(
            derive_provider(none, &labels(&[("kubernetes.azure.com/agentpool", "p")])).0,
            Provider::Azure
        );
        assert_eq!(derive_provider(none, &labels(&[])).0, Provider::OnPrem);
    }

    #[test]
    fn spot_and_pool_labels() {
        assert!(derive_spot(&labels(&[(
            "eks.amazonaws.com/capacityType",
            "SPOT"
        )])));
        assert!(!derive_spot(&labels(&[(
            "eks.amazonaws.com/capacityType",
            "ON_DEMAND"
        )])));
        assert!(derive_spot(&labels(&[(
            "cloud.google.com/gke-spot",
            "true"
        )])));
        assert!(derive_spot(&labels(&[(
            "kubernetes.azure.com/scalesetpriority",
            "spot"
        )])));
        assert!(derive_spot(&labels(&[(
            "karpenter.sh/capacity-type",
            "spot"
        )])));
        assert!(!derive_spot(&labels(&[])));
        assert_eq!(
            derive_pool(&labels(&[
                ("karpenter.sh/nodepool", "np"),
                ("cloud.google.com/gke-nodepool", "g")
            ]))
            .as_deref(),
            Some("g")
        );
        assert_eq!(derive_pool(&labels(&[])), None);
    }

    #[test]
    fn quantities() {
        assert_eq!(parse_cpu_cores("250m"), 0.25);
        assert_eq!(parse_cpu_cores("4"), 4.0);
        assert_eq!(parse_mem_gib("16Gi"), 16.0);
        assert_eq!(parse_mem_gib("512Mi"), 0.5);
        assert_eq!(parse_mem_gib("16777216Ki"), 16.0);
        assert_eq!(parse_mem_gib("1Ti"), 1024.0);
        assert_eq!(parse_mem_gib("garbage"), 0.0);
    }

    fn q(s: &str) -> Quantity {
        Quantity(s.to_string())
    }

    fn node(name: &str, pid: &str, lbl: &[(&str, &str)], gpu: Option<&str>) -> Node {
        let mut cap = BTreeMap::from([
            ("cpu".to_string(), q("8")),
            ("memory".to_string(), q("32Gi")),
        ]);
        if let Some(g) = gpu {
            cap.insert("nvidia.com/gpu".into(), q(g));
        }
        Node {
            metadata: ObjectMeta {
                name: Some(name.into()),
                labels: Some(
                    lbl.iter()
                        .map(|(k, v)| (k.to_string(), v.to_string()))
                        .collect(),
                ),
                ..Default::default()
            },
            spec: Some(NodeSpec {
                provider_id: Some(pid.into()),
                ..Default::default()
            }),
            status: Some(NodeStatus {
                allocatable: Some(BTreeMap::from([
                    ("cpu".to_string(), q("7910m")),
                    ("memory".to_string(), q("30Gi")),
                ])),
                capacity: Some(cap),
                ..Default::default()
            }),
            ..Default::default()
        }
    }

    #[test]
    fn node_fields_come_from_labels_and_status() {
        let n = derive_node(&node(
            "n1",
            "aws:///us-east-1a/i-1",
            &[
                (LABEL_INSTANCE_TYPE, "g5.2xlarge"),
                (LABEL_REGION, "us-east-1"),
                (LABEL_ZONE, "us-east-1a"),
                (LABEL_ARCH, "amd64"),
                ("eks.amazonaws.com/nodegroup", "gpu"),
                ("eks.amazonaws.com/capacityType", "SPOT"),
            ],
            Some("1"),
        ));
        assert_eq!(n.provider, "aws");
        assert_eq!(n.instance_type.as_deref(), Some("g5.2xlarge"));
        assert_eq!(n.region.as_deref(), Some("us-east-1"));
        assert_eq!(n.zone.as_deref(), Some("us-east-1a"));
        assert_eq!(n.pool.as_deref(), Some("gpu"));
        assert!(n.spot);
        assert_eq!(n.gpu, 1);
        assert_eq!(n.cpu_allocatable, 7.91);
        assert_eq!(n.mem_allocatable_gib, 30.0);
    }

    #[test]
    fn legacy_topology_labels_are_read() {
        let n = derive_node(&node(
            "n",
            "gce://p/z/n",
            &[("failure-domain.beta.kubernetes.io/zone", "z1")],
            None,
        ));
        assert_eq!(n.zone.as_deref(), Some("z1"));
        assert_eq!(n.region, None);
    }

    fn pod(ns: &str, name: &str, owner: Option<(&str, &str)>, node: &str, cpu: &str) -> Pod {
        Pod {
            metadata: ObjectMeta {
                name: Some(name.into()),
                namespace: Some(ns.into()),
                owner_references: owner.map(|(k, n)| {
                    vec![OwnerReference {
                        kind: k.into(),
                        name: n.into(),
                        controller: Some(true),
                        ..Default::default()
                    }]
                }),
                ..Default::default()
            },
            spec: Some(PodSpec {
                node_name: Some(node.into()),
                containers: vec![Container {
                    name: "c".into(),
                    resources: Some(ResourceRequirements {
                        requests: Some(BTreeMap::from([
                            ("cpu".to_string(), q(cpu)),
                            ("memory".to_string(), q("1Gi")),
                        ])),
                        ..Default::default()
                    }),
                    ..Default::default()
                }],
                ..Default::default()
            }),
            status: Some(PodStatus {
                phase: Some("Running".into()),
                ..Default::default()
            }),
            ..Default::default()
        }
    }

    #[test]
    fn zone_spread_flags_single_zone_workloads() {
        let mut nodes = vec![
            derive_node(&node("a", "aws://x", &[(LABEL_ZONE, "za")], None)),
            derive_node(&node("b", "aws://x", &[(LABEL_ZONE, "zb")], None)),
            derive_node(&node("c", "aws://x", &[], None)),
        ];
        let rs = Some(("ReplicaSet", "web-7d9f8b6c5"));
        let pods = vec![
            pod("shop", "web-1", rs, "a", "500m"),
            pod("shop", "web-2", rs, "a", "500m"),
            pod(
                "shop",
                "api-1",
                Some(("ReplicaSet", "api-65c7d")),
                "a",
                "250m",
            ),
            pod(
                "shop",
                "api-2",
                Some(("ReplicaSet", "api-65c7d")),
                "b",
                "250m",
            ),
            pod("shop", "mix-1", Some(("StatefulSet", "mix")), "a", "1"),
            pod("shop", "mix-2", Some(("StatefulSet", "mix")), "c", "1"),
            pod(
                "kube-system",
                "ds-1",
                Some(("DaemonSet", "agent")),
                "a",
                "100m",
            ),
            pod(
                "kube-system",
                "ds-2",
                Some(("DaemonSet", "agent")),
                "a",
                "100m",
            ),
        ];
        let w = place_pods(&mut nodes, &pods);
        let get = |n: &str| w.iter().find(|x| x.name == n).unwrap();
        assert_eq!(get("web").kind, "Deployment");
        assert!(get("web").single_zone);
        assert_eq!(get("web").zones.get("za"), Some(&2));
        assert!(!get("api").single_zone);
        assert_eq!(get("api").zones.len(), 2);
        // One pod sits on a node with no zone label: not claimed single-zone.
        assert!(!get("mix").single_zone);
        assert_eq!(get("mix").unzoned, 1);
        // DaemonSets are per node, never flagged.
        assert!(!get("agent").single_zone);
        assert_eq!(nodes[0].pods, 6);
        assert_eq!(nodes[0].cpu_requested, 2.45);
        // Flagged workloads sort first.
        assert_eq!(w[0].name, "web");
    }

    #[test]
    fn single_zone_cluster_is_not_a_workload_finding() {
        let mut nodes = vec![derive_node(&node(
            "a",
            "aws://x",
            &[(LABEL_ZONE, "za")],
            None,
        ))];
        let rs = Some(("ReplicaSet", "web-abc"));
        let w = place_pods(
            &mut nodes,
            &[pod("n", "w1", rs, "a", "1"), pod("n", "w2", rs, "a", "1")],
        );
        assert!(!w[0].single_zone);
    }

    #[test]
    fn finished_and_unscheduled_pods_are_ignored() {
        let mut nodes = vec![derive_node(&node("a", "aws://x", &[], None))];
        let mut done = pod("n", "j", Some(("Job", "j")), "a", "1");
        done.status = Some(PodStatus {
            phase: Some("Succeeded".into()),
            ..Default::default()
        });
        let mut pending = pod("n", "p", None, "a", "1");
        pending.spec.as_mut().unwrap().node_name = None;
        assert!(place_pods(&mut nodes, &[done, pending]).is_empty());
        assert_eq!(nodes[0].pods, 0);
    }

    #[test]
    fn dominant_provider_needs_a_majority() {
        let mk = |p: &str| CloudNode {
            provider: p.into(),
            ..derive_node(&node("x", "aws://x", &[], None))
        };
        assert_eq!(dominant_provider(&[]), "none");
        assert_eq!(dominant_provider(&[mk("aws"), mk("aws"), mk("gcp")]), "aws");
        assert_eq!(dominant_provider(&[mk("aws"), mk("gcp")]), "mixed");
    }

    #[test]
    fn pool_usage_sums_and_names_unlabelled() {
        let mut a = derive_node(&node(
            "a",
            "aws://x",
            &[("eks.amazonaws.com/nodegroup", "g")],
            None,
        ));
        a.cpu_requested = 2.0;
        let b = derive_node(&node("b", "aws://x", &[], None));
        let pools = pool_usage(&[a.clone(), a, b]);
        assert_eq!(pools[0].pool, "g");
        assert_eq!(pools[0].nodes, 2);
        assert_eq!(pools[0].cpu_requested, 4.0);
        assert_eq!(pools[1].pool, "(no pool label)");
    }

    #[test]
    fn demo_fleet_is_deterministic_and_multi_provider() {
        let a = serde_json::to_string(&demo_inventory()).unwrap();
        let b = serde_json::to_string(&demo_inventory()).unwrap();
        assert_eq!(a, b);
        let inv = demo_inventory();
        assert_eq!(inv.source, "demo");
        let providers: BTreeSet<_> = inv.clusters.iter().map(|c| c.provider.clone()).collect();
        for p in ["aws", "gcp", "azure", "openstack", "vsphere", "onprem"] {
            assert!(providers.contains(p), "missing {p}");
        }
        assert!(inv
            .clusters
            .iter()
            .flat_map(|c| &c.workloads)
            .any(|w| w.single_zone));
        assert!(inv.clusters.iter().flat_map(|c| &c.nodes).any(|n| n.spot));
        assert!(inv
            .clusters
            .iter()
            .flat_map(|c| &c.nodes)
            .any(|n| n.region.is_none()));
    }
}
