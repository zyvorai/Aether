// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { MetricBars, ProviderMark, RegionHeat, StackBar } from './CloudViz';
import {
  archMix,
  byProvider,
  byRegion,
  instanceMix,
  placementInsights,
  regionMatrix,
  spotSplit,
  totalsOf,
  zoneSpread,
  allNodes,
  NO_REGION,
  type CloudInventory,
  type CloudNode,
  type ClusterCloud,
} from '../../utils/cloud';

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

function node(over: Partial<CloudNode>): CloudNode {
  return {
    name: 'n', provider: 'aws', provider_scheme: 'aws', instance_type: 'm6i.large', region: 'us-east-1', zone: 'us-east-1a', arch: 'amd64', os: 'linux',
    pool: 'g', spot: false, ready: true, cpu_capacity: 4, cpu_allocatable: 3.5, mem_allocatable_gib: 14, gpu: 0, cpu_requested: 1, mem_requested_gib: 4, pods: 3, ...over,
  };
}
function cluster(name: string, nodes: CloudNode[], over: Partial<ClusterCloud> = {}): ClusterCloud {
  return { cluster: name, reachable: true, provider: 'aws', nodes, workloads: [], storage: [], pools: [], notes: [], ...over };
}
const inv = (clusters: ClusterCloud[]): CloudInventory => ({ source: 'demo', generated_at: 'x', clusters });

const fleet = inv([
  cluster('eks', [node({ name: 'a' }), node({ name: 'b', zone: 'us-east-1b', spot: true, gpu: 1, arch: 'arm64' })], {
    workloads: [{ namespace: 'shop', kind: 'Deployment', name: 'web', pods: 2, zones: { 'us-east-1a': 2 }, unzoned: 0, single_zone: true }],
  }),
  cluster('gke', [node({ name: 'c', provider: 'gcp', region: 'europe-west4', zone: 'europe-west4-a' }), node({ name: 'd', provider: 'gcp', region: null, zone: null })], { provider: 'gcp' }),
]);

describe('aggregation', () => {
  it('totals nodes, vCPU, memory and GPU', () => {
    expect(totalsOf(allNodes(fleet), 2)).toEqual({ clusters: 2, nodes: 4, cpu: 14, memGib: 56, gpu: 1 });
  });
  it('groups per provider with the clusters that hold them', () => {
    const rows = byProvider(fleet);
    expect(rows.map((r) => [r.provider, r.nodes, r.clusters])).toEqual([['aws', 2, 1], ['gcp', 2, 1]]);
  });
  it('keeps a region apart per provider and names nodes without a region label', () => {
    const rows = byRegion(fleet);
    expect(rows.find((r) => r.provider === 'gcp' && r.region === NO_REGION)?.nodes).toBe(1);
    const m = regionMatrix(fleet);
    expect(m.count('us-east-1', 'aws')).toBe(2);
    expect(m.count('us-east-1', 'gcp')).toBe(0);
    expect(m.max).toBe(2);
  });
  it('counts spot only when labelled, and mixes', () => {
    expect(spotSplit(allNodes(fleet))).toEqual({ spot: 1, notSpot: 3 });
    expect(archMix(allNodes(fleet))[0]).toEqual({ key: 'amd64', count: 3 });
    expect(instanceMix([node({ instance_type: null })])[0].key).toBe('(no instance-type label)');
  });
  it('spreads nodes across zones, naming the unlabelled', () => {
    expect(zoneSpread(fleet.clusters[1].nodes).map((z) => z.zone)).toEqual(['(no zone label)', 'europe-west4-a']);
  });
});

describe('placement insights', () => {
  const found = placementInsights(fleet);
  it('flags a single-zone workload with a link to it', () => {
    const w = found.find((i) => i.kind === 'single-zone-workload');
    expect(w?.detail).toContain('us-east-1a');
    expect(w?.href).toContain('/clusters/browse?cluster=eks');
    expect(w?.href).toContain('workload=shop%2Fweb');
  });
  it('flags a single-region cluster and partly unlabelled nodes', () => {
    expect(found.some((i) => i.kind === 'single-region-cluster' && i.cluster === 'eks')).toBe(true);
    expect(found.some((i) => i.kind === 'no-region-label' && i.cluster === 'gke' && i.detail.startsWith('1 of 2'))).toBe(true);
    expect(found.some((i) => i.kind === 'no-zone-label' && i.cluster === 'gke')).toBe(true);
  });
  it('skips unreachable clusters', () => {
    expect(placementInsights(inv([cluster('x', [], { reachable: false })]))).toEqual([]);
  });
});

describe('components', () => {
  it('StackBar is an image with a text summary naming every segment, one tab stop', () => {
    const out = html(createElement(StackBar, { title: 'Nodes', unit: 'nodes', segments: [{ key: 'a', label: 'A', value: 3, tone: 'var(--tone-sky)' }, { key: 'b', label: 'B', value: 1, tone: 'var(--tone-amber)' }] }));
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Nodes: A 3 (75%), B 1 (25%). Total 4 nodes."');
    expect(out).toContain('tabindex="0"');
  });
  it('StackBar shows an honest empty state', () => {
    expect(html(createElement(StackBar, { title: 't', unit: 'u', segments: [], empty: 'Nothing here' }))).toContain('Nothing here');
  });
  it('ProviderMark is decorative and every provider has a distinct shape', () => {
    const shapes = new Set(['aws', 'gcp', 'azure', 'openstack', 'vsphere', 'kubevirt', 'other', 'onprem'].map((p) => html(createElement(ProviderMark, { provider: p as never })).replace(/ style="[^"]*"/, '')));
    expect(shapes.size).toBe(8);
    expect(html(createElement(ProviderMark, { provider: 'aws' }))).toContain('aria-hidden="true"');
  });
  it('MetricBars prints the numbers as text', () => {
    const out = html(createElement(MetricBars, { label: 'x', rows: [{ key: 'a', label: 'AWS', value: 2, text: '2 nodes · 7 vCPU' }] }));
    expect(out).toContain('2 nodes · 7 vCPU');
  });
  it('RegionHeat is a table with counts, and empties say so', () => {
    const out = html(createElement(RegionHeat, { matrix: regionMatrix(fleet) }));
    expect(out).toContain('<table');
    expect(out).toContain('us-east-1, AWS: 2 nodes');
    expect(html(createElement(RegionHeat, { matrix: regionMatrix(inv([])) }))).toContain('No nodes to map yet.');
  });
});

import { plural } from '../../utils/cloud';
describe('plural', () => {
  it('uses the singular for exactly one', () => {
    expect([plural(1, 'node'), plural(0, 'node'), plural(2, 'class', 'classes')]).toEqual(['node', 'nodes', 'classes']);
  });
});
