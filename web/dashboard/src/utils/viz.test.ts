// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { describe, expect, it } from 'vitest';
import { healthTakeaway, approvalFunnel, bucketIndexes, heatGrid, layerGraph, linePath, meanPerBucket, nextCursor, severityOf, summarise } from './viz';

describe('severityOf', () => {
  it('folds API words into three levels', () => {
    expect(severityOf('CRITICAL')).toBe('critical');
    expect(severityOf('error')).toBe('critical');
    expect(severityOf('Warning')).toBe('warning');
    expect(severityOf('info')).toBe('info');
    expect(severityOf(undefined)).toBe('info');
  });
});

describe('bucketIndexes', () => {
  it('keeps empty buckets and ignores out-of-range and bad dates', () => {
    const b = bucketIndexes([1000, 1500, 9000, 'nope', 99999], 1000, 11000, 5);
    expect(b.buckets).toHaveLength(5);
    expect(b.buckets.map((x) => x.items.length)).toEqual([2, 0, 0, 0, 1]);
  });
});

describe('summarise and linePath', () => {
  it('summarises while skipping nulls', () => {
    expect(summarise([1, null, 5, 3])).toEqual({ points: 3, latest: 3, min: 1, max: 5 });
    expect(summarise([null])).toEqual({ points: 0, latest: null, min: null, max: null });
  });
  it('breaks the line at a gap instead of drawing zero', () => {
    const { line, points } = linePath([1, 2, null, 4, 5], 100, 20);
    expect(points[2]).toBeNull();
    expect(line.match(/M/g)).toHaveLength(2);
  });
  it('honours a fixed floor', () => {
    const { points } = linePath([0, 0, 0], 100, 20, 3, 0, 1);
    expect(points[0]!.y).toBe(17);
  });
});

describe('nextCursor', () => {
  it('moves and clamps', () => {
    expect(nextCursor('ArrowRight', -1, 3)).toBe(0);
    expect(nextCursor('ArrowRight', 2, 3)).toBe(2);
    expect(nextCursor('ArrowLeft', 0, 3)).toBe(0);
    expect(nextCursor('End', 0, 3)).toBe(2);
    expect(nextCursor('x', 0, 3)).toBeNull();
    expect(nextCursor('Home', 2, 0)).toBeNull();
  });
});

describe('layerGraph', () => {
  it('puts dependencies in lower layers', () => {
    const g = layerGraph(['web', 'api', 'db'], [{ from: 'web', to: 'api' }, { from: 'api', to: 'db' }]);
    expect(g.layer.get('db')).toBe(0);
    expect(g.layer.get('api')).toBe(1);
    expect(g.layer.get('web')).toBe(2);
  });
  it('survives cycles and unknown nodes', () => {
    const g = layerGraph(['a', 'b'], [{ from: 'a', to: 'b' }, { from: 'b', to: 'a' }, { from: 'a', to: 'ghost' }]);
    expect(g.layers.flat().sort()).toEqual(['a', 'b']);
  });
});

describe('approvalFunnel', () => {
  it('counts each status against all proposals', () => {
    const rows = approvalFunnel(['approved', 'approved', 'rejected', 'pending']);
    expect(rows[0]).toMatchObject({ key: 'proposed', count: 4, percent: 100 });
    expect(rows.find((r) => r.key === 'approved')).toMatchObject({ count: 2, percent: 50 });
    expect(rows.find((r) => r.key === 'expired')?.count).toBe(0);
  });
  it('does not divide by zero', () => {
    expect(approvalFunnel([]).every((r) => r.percent === 0)).toBe(true);
  });
});

describe('meanPerBucket', () => {
  it('leaves days without data as null', () => {
    const r = meanPerBucket([{ at: new Date(1000).toISOString(), value: 10 }, { at: new Date(1100).toISOString(), value: 20 }], 1000, 4000, 3);
    expect(r).toEqual([15, null, null]);
  });
});

describe('heatGrid', () => {
  it('groups by cluster (or runtime) and namespace', () => {
    const g = heatGrid(
      [
        { name: 'a', runtime: 'kubernetes', cluster: 'prod', namespace: 'pay', status: 'running' },
        { name: 'b', runtime: 'kubernetes', cluster: 'prod', namespace: 'pay', status: 'failed' },
        { name: 'c', runtime: 'podman', status: 'running' },
      ],
      (s) => (s === 'running' ? 'running' : 'failing'),
    );
    expect(g.rows).toEqual(['podman', 'prod']);
    expect(g.cells.get('prod\u0000pay')).toMatchObject({ total: 2, running: 1, failing: 1 });
    expect(g.cols).toContain('no namespace');
  });
});

describe('healthTakeaway', () => {
  it('says so when nothing is checked', () => {
    expect(healthTakeaway({ healthy: 0, degraded: 0, unhealthy: 0, unknown: 0, circuits_open: 0 })).toBe('No workloads are under health checks yet.');
  });
  it('counts only the states that are present', () => {
    expect(healthTakeaway({ healthy: 3, degraded: 1, unhealthy: 0, unknown: 0, circuits_open: 1 })).toBe('3 of 4 workloads healthy; 1 degraded, 1 circuit open.');
    expect(healthTakeaway({ healthy: 2, degraded: 0, unhealthy: 0, unknown: 0, circuits_open: 0 })).toBe('2 of 2 workloads healthy.');
  });
});
