// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { describe, expect, it } from 'vitest';
import { bucketByTime, tallyBy } from './strips';

describe('bucketByTime', () => {
  it('returns null for fewer than two distinct moments', () => {
    expect(bucketByTime([])).toBeNull();
    expect(bucketByTime(['2026-01-01T00:00:00Z'])).toBeNull();
    expect(bucketByTime(['2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'])).toBeNull();
    expect(bucketByTime(['nope', 'also nope'])).toBeNull();
  });

  it('puts the earliest in the first bucket and the latest in the last, losing none', () => {
    const r = bucketByTime(['2026-01-01T00:00:00Z', '2026-01-01T00:30:00Z', '2026-01-01T01:00:00Z'], 4)!;
    expect(r.counts).toEqual([1, 0, 1, 1]);
    expect(r.counts.reduce((a, b) => a + b, 0)).toBe(3);
  });
});

describe('tallyBy', () => {
  it('counts largest first, ties by name, blanks as unknown', () => {
    expect(tallyBy(['b', 'a', 'b', '', 'a', 'c'], (s) => s)).toEqual([
      { key: 'a', count: 2 },
      { key: 'b', count: 2 },
      { key: 'c', count: 1 },
      { key: 'unknown', count: 1 },
    ]);
  });
});
