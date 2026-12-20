// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { WorkloadResponse } from '../types/api';
import { workloadCondition, type WorkloadCondition } from './workloadStatus';

export function isAetherManaged(workload: WorkloadResponse): boolean {
  return (workload.source ?? 'aether') === 'aether';
}

export function countAetherManaged(workloads: WorkloadResponse[]): number {
  return workloads.filter(isAetherManaged).length;
}

/** Aether-managed workloads first, then newest first within each group. */
export function sortWorkloadsForDisplay(workloads: WorkloadResponse[]): WorkloadResponse[] {
  return [...workloads].sort((a, b) => {
    const aManaged = isAetherManaged(a) ? 0 : 1;
    const bManaged = isAetherManaged(b) ? 0 : 1;
    if (aManaged !== bManaged) return aManaged - bManaged;
    const aTime = Date.parse(a.created_at) || 0;
    const bTime = Date.parse(b.created_at) || 0;
    return bTime - aTime;
  });
}

export function parseCreatedWorkloadName(message: string | undefined): string | null {
  if (!message) return null;
  const match = message.match(/Workload\s+(.+?)\s+created/i);
  return match?.[1] ?? null;
}

export type WorkloadSort = 'problems' | 'name' | 'newest' | 'oldest';

export const WORKLOAD_SORTS: { value: WorkloadSort; label: string }[] = [
  { value: 'problems', label: 'Problems' },
  { value: 'name', label: 'Name' },
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
];

export function parseWorkloadSort(raw: string | null | undefined): WorkloadSort {
  return WORKLOAD_SORTS.some((s) => s.value === raw) ? (raw as WorkloadSort) : 'problems';
}

const PROBLEM_RANK: Record<WorkloadCondition, number> = { failing: 0, degraded: 1, unknown: 2, stopped: 3, running: 4 };

/** Orders a list for the Workloads page. Ties fall back to the default order (managed first, then newest). */
export function sortWorkloads(workloads: WorkloadResponse[], mode: WorkloadSort): WorkloadResponse[] {
  const base = sortWorkloadsForDisplay(workloads);
  const time = (w: WorkloadResponse) => Date.parse(w.created_at) || 0;
  switch (mode) {
    case 'name':
      return [...workloads].sort((a, b) => a.name.localeCompare(b.name));
    case 'newest':
      return [...workloads].sort((a, b) => time(b) - time(a));
    case 'oldest':
      return [...workloads].sort((a, b) => time(a) - time(b));
    default: {
      const idx = new Map(base.map((w, i) => [w, i]));
      return [...base].sort((a, b) => PROBLEM_RANK[workloadCondition(a.status)] - PROBLEM_RANK[workloadCondition(b.status)] || idx.get(a)! - idx.get(b)!);
    }
  }
}
