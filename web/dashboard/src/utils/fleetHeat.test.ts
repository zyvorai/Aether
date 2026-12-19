// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { describe, expect, it } from 'vitest';
import { fleetHealth, groupByRuntime } from './fleetHeat';
import type { WorkloadResponse } from '../types/api';

const w = (name: string, runtime: string, status: string): WorkloadResponse => ({
  name,
  runtime,
  status,
  image: 'x',
  created_at: '2026-01-01T00:00:00Z',
});

describe('groupByRuntime', () => {
  it('groups by runtime, largest first, and puts problems first in a group', () => {
    const groups = groupByRuntime([
      w('a', 'podman', 'running'),
      w('b', 'kubernetes', 'running'),
      w('c', 'podman', 'failed'),
      w('d', 'podman', 'pending'),
    ]);
    expect(groups.map((g) => g.label)).toEqual(['Podman', 'Kubernetes']);
    expect(groups[0].tiles.map((t) => t.name)).toEqual(['c', 'd', 'a']);
    expect(groups[0].tone).toBe('sky');
  });

  it('keeps an unknown or empty runtime visible', () => {
    const groups = groupByRuntime([w('x', '', 'running'), w('y', 'nomad', 'running')]);
    expect(groups.map((g) => g.label).sort()).toEqual(['Unreported', 'nomad']);
    expect(groups.every((g) => g.tone === 'slate')).toBe(true);
  });
});

describe('fleetHealth', () => {
  it('is empty with no workloads', () => {
    expect(fleetHealth([])).toEqual({ total: 0, running: 0, percent: 0, verdict: 'empty' });
  });

  it('reports the share running and the worst condition', () => {
    expect(fleetHealth([w('a', 'podman', 'running'), w('b', 'podman', 'running')]).verdict).toBe('healthy');
    expect(fleetHealth([w('a', 'podman', 'running'), w('b', 'podman', 'pending')])).toMatchObject({ percent: 50, verdict: 'attention' });
    expect(fleetHealth([w('a', 'podman', 'running'), w('b', 'podman', 'failed'), w('c', 'podman', 'stopped')])).toMatchObject({ percent: 33, verdict: 'critical' });
  });
});
