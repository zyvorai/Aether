// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { WorkloadResponse } from '../types/api';
import { workloadCondition, type WorkloadCondition } from './workloadStatus';

export interface HeatTile {
  name: string;
  condition: WorkloadCondition;
  status: string;
}

export interface HeatGroup {
  runtime: string;
  label: string;
  tone: 'sky' | 'amber' | 'violet' | 'teal' | 'slate';
  tiles: HeatTile[];
}

const RUNTIMES: Record<string, { label: string; tone: HeatGroup['tone'] }> = {
  podman: { label: 'Podman', tone: 'sky' },
  docker: { label: 'Docker', tone: 'amber' },
  kubernetes: { label: 'Kubernetes', tone: 'violet' },
  kubevirt: { label: 'KubeVirt', tone: 'teal' },
};

// Worst first inside a group, so a problem is never hidden at the end of a long row.
const SEVERITY: Record<WorkloadCondition, number> = { failing: 0, degraded: 1, unknown: 2, stopped: 3, running: 4 };

/** One group per runtime (largest first), one tile per workload, problems first. */
export function groupByRuntime(workloads: readonly WorkloadResponse[]): HeatGroup[] {
  const groups = new Map<string, HeatGroup>();
  for (const w of workloads) {
    const key = (w.runtime ?? '').toLowerCase();
    let group = groups.get(key);
    if (!group) {
      const known = RUNTIMES[key];
      group = { runtime: key, label: known?.label ?? (key || 'Unreported'), tone: known?.tone ?? 'slate', tiles: [] };
      groups.set(key, group);
    }
    group.tiles.push({ name: w.name, condition: workloadCondition(w.status), status: w.status });
  }
  const out = [...groups.values()];
  for (const g of out) {
    g.tiles.sort((a, b) => SEVERITY[a.condition] - SEVERITY[b.condition] || a.name.localeCompare(b.name));
  }
  return out.sort((a, b) => b.tiles.length - a.tiles.length || a.label.localeCompare(b.label));
}

export interface FleetHealth {
  total: number;
  running: number;
  /** Whole percent of workloads that are running; 0 for an empty fleet. */
  percent: number;
  verdict: 'healthy' | 'attention' | 'critical' | 'empty';
}

export function fleetHealth(workloads: readonly WorkloadResponse[]): FleetHealth {
  const total = workloads.length;
  if (total === 0) return { total, running: 0, percent: 0, verdict: 'empty' };
  let running = 0;
  let failing = 0;
  let degraded = 0;
  for (const w of workloads) {
    const c = workloadCondition(w.status);
    if (c === 'running') running += 1;
    else if (c === 'failing') failing += 1;
    else if (c === 'degraded') degraded += 1;
  }
  const verdict = failing > 0 ? 'critical' : degraded > 0 ? 'attention' : 'healthy';
  return { total, running, percent: Math.round((running / total) * 100), verdict };
}
