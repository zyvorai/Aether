// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { describe, expect, it } from 'vitest';
import { formatAge } from './age';
import { parseWorkloadSort, sortWorkloads } from './workloadFilters';
import { summariseSince } from './sinceVisit';
import type { WorkloadResponse } from '../types/api';

const NOW = Date.parse('2026-12-20T12:00:00Z');
const w = (name: string, status: string, ageH: number): WorkloadResponse => ({ name, runtime: 'podman', image: 'i', status, created_at: new Date(NOW - ageH * 3_600_000).toISOString() });

describe('formatAge', () => {
  it('uses the largest short unit', () => {
    expect(formatAge(new Date(NOW - 20_000).toISOString(), NOW)).toBe('just now');
    expect(formatAge(new Date(NOW - 12 * 60_000).toISOString(), NOW)).toBe('12m');
    expect(formatAge(new Date(NOW - 5 * 3_600_000).toISOString(), NOW)).toBe('5h');
    expect(formatAge(new Date(NOW - 3 * 86_400_000).toISOString(), NOW)).toBe('3d');
    expect(formatAge(new Date(NOW - 30 * 86_400_000).toISOString(), NOW)).toBe('4w');
  });
  it('says so when the date is missing or invalid', () => {
    expect(formatAge(undefined, NOW)).toBe('—');
    expect(formatAge('nope', NOW)).toBe('—');
  });
});

describe('sortWorkloads', () => {
  const list = [w('a-run', 'Running', 1), w('b-fail', 'Failed', 50), w('c-deg', 'Degraded', 2), w('d-stop', 'Stopped', 3)];
  it('puts problems first by default, failing before degraded', () => {
    expect(sortWorkloads(list, 'problems').map((x) => x.name)).toEqual(['b-fail', 'c-deg', 'd-stop', 'a-run']);
  });
  it('sorts by name, newest and oldest', () => {
    expect(sortWorkloads(list, 'name')[0].name).toBe('a-run');
    expect(sortWorkloads(list, 'newest')[0].name).toBe('a-run');
    expect(sortWorkloads(list, 'oldest')[0].name).toBe('b-fail');
  });
  it('falls back to problems first for an unknown value', () => {
    expect(parseWorkloadSort('bogus')).toBe('problems');
    expect(parseWorkloadSort('name')).toBe('name');
  });
});

describe('summariseSince', () => {
  const at = (h: number) => new Date(NOW - h * 3_600_000).toISOString();
  it('counts only records after the last visit', () => {
    const s = summariseSince(NOW - 2 * 3_600_000, [
      { at: at(1), kind: 'deploy' },
      { at: at(5), kind: 'deploy' },
      { at: at(0.5), kind: 'incident' },
      { at: at(1.5), kind: 'operation' },
    ], [
      { timestamp: at(1), severity: 'critical' },
      { timestamp: at(1), severity: 'info' },
      { timestamp: at(9), severity: 'critical' },
    ]);
    expect(s).toMatchObject({ deploys: 1, incidents: 1, otherChanges: 1, events: 2, criticalEvents: 1, quiet: false });
  });
  it('is quiet when nothing is newer', () => {
    expect(summariseSince(NOW, [{ at: at(1), kind: 'deploy' }], [{ timestamp: at(1), severity: 'info' }]).quiet).toBe(true);
  });
});
