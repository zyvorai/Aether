// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

/**
 * Splits timestamps into equal-width buckets between the earliest and latest.
 * Returns null when there is nothing worth charting (fewer than two distinct
 * moments), so a page shows no chart rather than one flat bar.
 */
export function bucketByTime(
  timestamps: readonly string[],
  buckets = 12,
): { counts: number[]; start: number; end: number } | null {
  const times = timestamps.map((t) => Date.parse(t)).filter((t) => Number.isFinite(t));
  if (times.length < 2) return null;
  const start = Math.min(...times);
  const end = Math.max(...times);
  if (end === start) return null;
  const width = (end - start) / buckets;
  const counts = new Array<number>(buckets).fill(0);
  for (const t of times) {
    counts[Math.min(buckets - 1, Math.floor((t - start) / width))] += 1;
  }
  return { counts, start, end };
}

/** Counts items by a key, largest first. */
export function tallyBy<T>(items: readonly T[], key: (item: T) => string): Array<{ key: string; count: number }> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item) || 'unknown';
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return [...counts.entries()].map(([k, count]) => ({ key: k, count })).sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}
