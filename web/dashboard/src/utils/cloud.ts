// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

/**
 * Cloud views. Every number here is summed from Kubernetes node, pod,
 * StorageClass and PersistentVolume metadata served by `GET /api/cluster/cloud`.
 * There is no price, billing or provider API behind any of it.
 */

export type ProviderId = 'aws' | 'gcp' | 'azure' | 'openstack' | 'vsphere' | 'kubevirt' | 'other' | 'onprem';

export interface CloudNode {
  name: string;
  provider: ProviderId;
  provider_scheme: string | null;
  instance_type: string | null;
  region: string | null;
  zone: string | null;
  arch: string | null;
  os: string | null;
  pool: string | null;
  spot: boolean;
  ready: boolean;
  cpu_capacity: number;
  cpu_allocatable: number;
  mem_allocatable_gib: number;
  gpu: number;
  cpu_requested: number;
  mem_requested_gib: number;
  pods: number;
}

export interface WorkloadSpread {
  namespace: string;
  kind: string;
  name: string;
  pods: number;
  zones: Record<string, number>;
  unzoned: number;
  single_zone: boolean;
}

export interface StorageUse {
  provisioner: string;
  storage_classes: number;
  volumes: number;
  capacity_gib: number;
}

export interface PoolUse {
  pool: string;
  provider: ProviderId;
  nodes: number;
  spot_nodes: number;
  cpu_allocatable: number;
  cpu_requested: number;
  mem_allocatable_gib: number;
  mem_requested_gib: number;
}

export interface ClusterCloud {
  cluster: string;
  reachable: boolean;
  provider: ProviderId | 'mixed' | 'none';
  nodes: CloudNode[];
  workloads: WorkloadSpread[];
  storage: StorageUse[];
  pools: PoolUse[];
  notes: string[];
}

export interface CloudInventory {
  source: 'kubernetes-node-metadata' | 'demo';
  generated_at: string;
  clusters: ClusterCloud[];
}

export const PROVIDER_ORDER: ProviderId[] = ['aws', 'gcp', 'azure', 'openstack', 'vsphere', 'kubevirt', 'other', 'onprem'];

export const PROVIDER_META: Record<ProviderId, { name: string; tone: string; shape: 'circle' | 'square' | 'triangle' | 'diamond' | 'hexagon' | 'plus' | 'ring' | 'dash' }> = {
  aws: { name: 'AWS', tone: 'var(--tone-amber)', shape: 'circle' },
  gcp: { name: 'Google Cloud', tone: 'var(--tone-sky)', shape: 'square' },
  azure: { name: 'Azure', tone: 'var(--tone-violet)', shape: 'triangle' },
  openstack: { name: 'OpenStack', tone: 'var(--tone-pink)', shape: 'diamond' },
  vsphere: { name: 'vSphere', tone: 'var(--tone-teal)', shape: 'hexagon' },
  kubevirt: { name: 'KubeVirt', tone: 'var(--tone-rust)', shape: 'plus' },
  other: { name: 'Other cloud', tone: 'var(--tone-emerald)', shape: 'ring' },
  onprem: { name: 'On-prem / unknown', tone: 'var(--tone-slate)', shape: 'dash' },
};

export const SOURCE_LABEL = 'From Kubernetes node metadata. No cloud-provider API or credentials, and no prices.';

export function providerName(p: string): string {
  return p === 'mixed' ? 'Mixed' : p === 'none' ? 'No nodes' : (PROVIDER_META[p as ProviderId]?.name ?? p);
}

const sum = (xs: readonly number[]) => xs.reduce((a, b) => a + b, 0);
const r1 = (n: number) => Math.round(n * 10) / 10;

export interface Totals {
  clusters: number;
  nodes: number;
  cpu: number;
  memGib: number;
  gpu: number;
}

export function totalsOf(nodes: readonly CloudNode[], clusters = 0): Totals {
  return {
    clusters,
    nodes: nodes.length,
    cpu: r1(sum(nodes.map((n) => n.cpu_allocatable))),
    memGib: r1(sum(nodes.map((n) => n.mem_allocatable_gib))),
    gpu: sum(nodes.map((n) => n.gpu)),
  };
}

/** Only clusters we could read; an unreachable cluster has no nodes to count. */
export function allNodes(inv: CloudInventory): CloudNode[] {
  return inv.clusters.flatMap((c) => c.nodes);
}

export interface ProviderRow extends Totals {
  provider: ProviderId;
}

export function byProvider(inv: CloudInventory): ProviderRow[] {
  const rows: ProviderRow[] = [];
  for (const p of PROVIDER_ORDER) {
    const nodes = allNodes(inv).filter((n) => n.provider === p);
    if (!nodes.length) continue;
    const clusters = inv.clusters.filter((c) => c.nodes.some((n) => n.provider === p)).length;
    rows.push({ provider: p, ...totalsOf(nodes, clusters) });
  }
  return rows;
}

export const NO_REGION = '(no region label)';
export const NO_ZONE = '(no zone label)';

export interface RegionRow extends Totals {
  region: string;
  provider: ProviderId;
}

/** One row per provider+region (a region name can repeat across providers). */
export function byRegion(inv: CloudInventory): RegionRow[] {
  const map = new Map<string, CloudNode[]>();
  for (const c of inv.clusters) {
    for (const n of c.nodes) {
      const key = `${n.provider}\u0000${n.region ?? NO_REGION}`;
      map.set(key, [...(map.get(key) ?? []), n]);
    }
  }
  const rows: RegionRow[] = [];
  for (const [key, nodes] of map) {
    const [provider, region] = key.split('\u0000');
    const clusters = inv.clusters.filter((c) => c.nodes.some((n) => n.provider === provider && (n.region ?? NO_REGION) === region)).length;
    rows.push({ provider: provider as ProviderId, region, ...totalsOf(nodes, clusters) });
  }
  return rows.sort((a, b) => b.nodes - a.nodes || a.region.localeCompare(b.region));
}

export interface HeatMatrix {
  regions: string[];
  providers: ProviderId[];
  count: (region: string, provider: ProviderId) => number;
  max: number;
}

/** Region x provider node counts. */
export function regionMatrix(inv: CloudInventory): HeatMatrix {
  const rows = byRegion(inv);
  const regions = [...new Set(rows.map((r) => r.region))];
  const providers = PROVIDER_ORDER.filter((p) => rows.some((r) => r.provider === p));
  const cell = new Map(rows.map((r) => [`${r.region}\u0000${r.provider}`, r.nodes]));
  return {
    regions,
    providers,
    count: (region, provider) => cell.get(`${region}\u0000${provider}`) ?? 0,
    max: Math.max(0, ...rows.map((r) => r.nodes)),
  };
}

export interface Split {
  spot: number;
  notSpot: number;
}

export function spotSplit(nodes: readonly CloudNode[]): Split {
  const spot = nodes.filter((n) => n.spot).length;
  return { spot, notSpot: nodes.length - spot };
}

export function tally(values: readonly (string | null | undefined)[], missing: string): Array<{ key: string; count: number }> {
  const m = new Map<string, number>();
  for (const v of values) m.set(v || missing, (m.get(v || missing) ?? 0) + 1);
  return [...m].map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

export const archMix = (nodes: readonly CloudNode[]) => tally(nodes.map((n) => n.arch), 'unlabelled');
export const instanceMix = (nodes: readonly CloudNode[]) => tally(nodes.map((n) => n.instance_type), '(no instance-type label)');

export interface ZoneRow {
  zone: string;
  nodes: number;
  cpu: number;
  pods: number;
}

export function zoneSpread(nodes: readonly CloudNode[]): ZoneRow[] {
  const m = new Map<string, CloudNode[]>();
  for (const n of nodes) m.set(n.zone ?? NO_ZONE, [...(m.get(n.zone ?? NO_ZONE) ?? []), n]);
  return [...m]
    .map(([zone, ns]) => ({ zone, nodes: ns.length, cpu: r1(sum(ns.map((n) => n.cpu_allocatable))), pods: sum(ns.map((n) => n.pods)) }))
    .sort((a, b) => a.zone.localeCompare(b.zone));
}

export type InsightKind = 'single-zone-workload' | 'single-region-cluster' | 'no-region-label' | 'no-zone-label';

export interface Insight {
  id: string;
  kind: InsightKind;
  cluster: string;
  title: string;
  detail: string;
  /** In-app link. */
  href: string;
}

export const KIND_LABEL: Record<InsightKind, string> = {
  'single-zone-workload': 'Single-zone workload',
  'single-region-cluster': 'Single region',
  'no-region-label': 'No region label',
  'no-zone-label': 'No zone label',
};

const q = encodeURIComponent;

/** Placement findings. Each states what was observed, not what to do about it. */
export function placementInsights(inv: CloudInventory): Insight[] {
  const out: Insight[] = [];
  for (const c of inv.clusters) {
    if (!c.reachable || c.nodes.length === 0) continue;
    const here = `/cloud?tab=cluster&cluster=${q(c.cluster)}`;
    for (const w of c.workloads.filter((x) => x.single_zone)) {
      const zone = Object.keys(w.zones)[0];
      out.push({
        id: `${c.cluster}/${w.namespace}/${w.kind}/${w.name}`,
        kind: 'single-zone-workload',
        cluster: c.cluster,
        title: `${w.namespace}/${w.name}`,
        detail: `All ${w.pods} pods run in ${zone}; the cluster has nodes in other zones.`,
        href: `/clusters/browse?cluster=${q(c.cluster)}&namespace=${q(w.namespace)}&kind=${q(w.kind)}&workload=${q(`${w.namespace}/${w.name}`)}`,
      });
    }
    const regions = new Set(c.nodes.map((n) => n.region).filter(Boolean));
    if (regions.size === 1) {
      out.push({
        id: `${c.cluster}/single-region`,
        kind: 'single-region-cluster',
        cluster: c.cluster,
        title: c.cluster,
        detail: `All nodes with a region label are in ${[...regions][0]}.`,
        href: here,
      });
    }
    const noRegion = c.nodes.filter((n) => !n.region).length;
    if (noRegion > 0 && noRegion < c.nodes.length) {
      out.push({
        id: `${c.cluster}/no-region`,
        kind: 'no-region-label',
        cluster: c.cluster,
        title: c.cluster,
        detail: `${noRegion} of ${c.nodes.length} nodes carry no topology.kubernetes.io/region label.`,
        href: here,
      });
    }
    const noZone = c.nodes.filter((n) => !n.zone).length;
    if (noZone > 0 && noZone < c.nodes.length) {
      out.push({
        id: `${c.cluster}/no-zone`,
        kind: 'no-zone-label',
        cluster: c.cluster,
        title: c.cluster,
        detail: `${noZone} of ${c.nodes.length} nodes carry no topology.kubernetes.io/zone label.`,
        href: here,
      });
    }
  }
  return out;
}

export function pct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

export function plural(n: number, one: string, many = `${one}s`): string {
  return n === 1 ? one : many;
}
