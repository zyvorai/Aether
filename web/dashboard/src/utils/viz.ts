// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

/** Pure helpers behind the chart components in components/viz. */

export type Sev = 'critical' | 'warning' | 'info';

/** Maps whatever the API calls a severity onto the three levels the charts show. */
export function severityOf(raw: string | null | undefined): Sev {
  const s = (raw ?? '').toLowerCase();
  if (s === 'critical' || s === 'error' || s === 'fatal' || s === 'high') return 'critical';
  if (s === 'warning' || s === 'warn' || s === 'medium') return 'warning';
  return 'info';
}

export interface TimeBuckets {
  start: number;
  end: number;
  width: number;
  /** One entry per bucket, oldest first. */
  buckets: { from: number; to: number; items: number[] }[];
}

/**
 * Splits [start, end) into `count` equal buckets and drops the index of every
 * item whose time falls inside. Items outside the range or with a bad date are
 * ignored. Empty buckets are kept: a quiet hour is data, not a gap.
 */
export function bucketIndexes(times: readonly (string | number)[], start: number, end: number, count: number): TimeBuckets {
  const n = Math.max(1, Math.floor(count));
  const width = Math.max(1, (end - start) / n);
  const buckets = Array.from({ length: n }, (_, i) => ({ from: start + i * width, to: start + (i + 1) * width, items: [] as number[] }));
  times.forEach((t, idx) => {
    const ms = typeof t === 'number' ? t : Date.parse(t);
    if (!Number.isFinite(ms) || ms < start || ms > end) return;
    buckets[Math.min(n - 1, Math.floor((ms - start) / width))].items.push(idx);
  });
  return { start, end, width, buckets };
}

export interface SeriesSummary {
  points: number;
  latest: number | null;
  min: number | null;
  max: number | null;
}

export function summarise(values: readonly (number | null)[]): SeriesSummary {
  const real = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return {
    points: real.length,
    latest: real.length ? real[real.length - 1] : null,
    min: real.length ? Math.min(...real) : null,
    max: real.length ? Math.max(...real) : null,
  };
}

/** SVG path for a line over `values`; null entries break the line. */
export function linePath(values: readonly (number | null)[], w: number, h: number, pad = 3, floor?: number, ceil?: number): { line: string; area: string; points: ({ x: number; y: number } | null)[] } {
  const real = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const lo = floor ?? (real.length ? Math.min(...real) : 0);
  const hi = ceil ?? (real.length ? Math.max(...real) : 1);
  const span = hi - lo || 1;
  const step = values.length > 1 ? (w - pad * 2) / (values.length - 1) : 0;
  const points = values.map((v, i) =>
    v === null || !Number.isFinite(v) ? null : { x: pad + i * step, y: h - pad - ((v - lo) / span) * (h - pad * 2) },
  );
  let line = '';
  let area = '';
  let run: { x: number; y: number }[] = [];
  const flush = () => {
    if (run.length === 0) return;
    line += run.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ') + ' ';
    if (run.length > 1) {
      area += `${run.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ')} L${run[run.length - 1].x.toFixed(1)} ${h - pad} L${run[0].x.toFixed(1)} ${h - pad} Z `;
    }
    run = [];
  };
  for (const p of points) {
    if (p === null) flush();
    else run.push(p);
  }
  flush();
  return { line: line.trim(), area: area.trim(), points };
}

/** Round a count-like value for a label: 1,234 -> "1.2k". */
export function compact(n: number): string {
  if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k`;
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

/** Moves a roving cursor with the arrow, Home and End keys; returns null for other keys. */
export function nextCursor(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  if (key === 'ArrowRight' || key === 'ArrowDown') return Math.min(count - 1, current + 1);
  if (key === 'ArrowLeft' || key === 'ArrowUp') return Math.max(0, current - 1);
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  return null;
}

export interface Layered {
  /** Layer index per node: dependencies sit left of the nodes that need them. */
  layer: Map<string, number>;
  layers: string[][];
}

/**
 * Layers a dependency graph. An edge `from -> to` means "from depends on to",
 * so `to` is placed one layer to the left of `from`. Cycles are tolerated: a
 * node reached again while on the stack is ignored for depth purposes.
 */
export function layerGraph(nodes: readonly string[], edges: readonly { from: string; to: string }[]): Layered {
  const deps = new Map<string, string[]>();
  for (const n of nodes) deps.set(n, []);
  for (const e of edges) {
    if (!deps.has(e.from) || !deps.has(e.to) || e.from === e.to) continue;
    deps.get(e.from)!.push(e.to);
  }
  const memo = new Map<string, number>();
  const stack = new Set<string>();
  const depth = (n: string): number => {
    const known = memo.get(n);
    if (known !== undefined) return known;
    if (stack.has(n)) return 0;
    stack.add(n);
    let d = 0;
    for (const to of deps.get(n) ?? []) d = Math.max(d, depth(to) + 1);
    stack.delete(n);
    memo.set(n, d);
    return d;
  };
  const layer = new Map<string, number>();
  const layers: string[][] = [];
  // Layer 0 holds nodes that depend on nothing, so flip: x grows with depth.
  for (const n of nodes) {
    const d = depth(n);
    layer.set(n, d);
    (layers[d] ??= []).push(n);
  }
  return { layer, layers: layers.map((l) => l ?? []) };
}

export interface FunnelRow {
  key: string;
  label: string;
  count: number;
  /** Share of the first row, 0..100. */
  percent: number;
}

/** Rows for an approval funnel from proposal statuses. The first row is every proposal. */
export function approvalFunnel(statuses: readonly string[]): FunnelRow[] {
  const total = statuses.length;
  const count = (s: string) => statuses.filter((x) => x === s).length;
  const rows: [string, string, number][] = [
    ['proposed', 'Proposed', total],
    ['approved', 'Approved and ran', count('approved')],
    ['failed', 'Approved, then failed', count('failed')],
    ['rejected', 'Rejected', count('rejected')],
    ['expired', 'Expired', count('expired')],
    ['pending', 'Still waiting', count('pending')],
  ];
  return rows.map(([key, label, c]) => ({ key, label, count: c, percent: total ? Math.round((c / total) * 100) : 0 }));
}

/** Mean of resolved-incident durations (minutes) per day bucket; null where none resolved. */
export function meanPerBucket(items: readonly { at: string; value: number }[], start: number, end: number, count: number): (number | null)[] {
  const b = bucketIndexes(items.map((i) => i.at), start, end, count);
  return b.buckets.map((bk) => (bk.items.length ? bk.items.reduce((s, i) => s + items[i].value, 0) / bk.items.length : null));
}

export interface HeatSource {
  name: string;
  runtime: string;
  status: string;
  cluster?: string | null;
  namespace?: string | null;
}

export interface HeatGrid {
  rows: string[];
  cols: string[];
  /** key `${row}\u0000${col}` -> counts */
  cells: Map<string, { total: number; running: number; failing: number; names: string[] }>;
}

/**
 * Workloads laid out by place: rows are clusters (or the runtime when a workload has no cluster),
 * columns are namespaces (or "no namespace"). `classify` returns 'running' | 'failing' | other.
 */
export function heatGrid(workloads: readonly HeatSource[], classify: (status: string) => string): HeatGrid {
  const rows = new Set<string>();
  const cols = new Set<string>();
  const cells: HeatGrid['cells'] = new Map();
  for (const w of workloads) {
    const row = w.cluster || w.runtime || 'unreported';
    const col = w.namespace || 'no namespace';
    rows.add(row);
    cols.add(col);
    const key = `${row}\u0000${col}`;
    const c = cells.get(key) ?? { total: 0, running: 0, failing: 0, names: [] };
    c.total += 1;
    const cond = classify(w.status);
    if (cond === 'running') c.running += 1;
    if (cond === 'failing') c.failing += 1;
    c.names.push(w.name);
    cells.set(key, c);
  }
  return { rows: [...rows].sort(), cols: [...cols].sort(), cells };
}

export interface HalfCompare {
  /** Sum over the older half and the newer half (a middle point of an odd series is left out). */
  older: number;
  newer: number;
  direction: 'up' | 'down' | 'flat';
}

/** Compares the newer half of a series with the older half. Null points count as nothing. Null when there are fewer than 4 points. */
export function halfCompare(values: readonly (number | null)[]): HalfCompare | null {
  if (values.length < 4) return null;
  const h = Math.floor(values.length / 2);
  const add = (a: readonly (number | null)[]) => a.reduce<number>((t, v) => t + (v ?? 0), 0);
  const older = add(values.slice(0, h));
  const newer = add(values.slice(values.length - h));
  return { older, newer, direction: newer > older ? 'up' : newer < older ? 'down' : 'flat' };
}

/**
 * One sentence that says what a count series shows, e.g. "9 in 14 days; the last 7 days had 3, up from 1 in the 7 before."
 * `noun` is what is counted ("deploys"); `unitDays` the length of one point in days.
 */
export function countTakeaway(values: readonly (number | null)[], noun: string, unitDays = 1): string {
  const total = values.reduce<number>((t, v) => t + (v ?? 0), 0);
  const days = values.length * unitDays;
  if (total === 0) return `No ${noun} in ${days} days.`;
  const base = `${total} ${noun} in ${days} days`;
  const c = halfCompare(values);
  if (!c) return `${base}.`;
  const span = Math.floor(values.length / 2) * unitDays;
  if (c.direction === 'flat') return `${base}; the last ${span} days matched the ${span} before (${c.newer}).`;
  return `${base}; the last ${span} days had ${c.newer}, ${c.direction === 'up' ? 'up' : 'down'} from ${c.older} in the ${span} before.`;
}

/** One sentence for the top of the health page, from the orchestrator summary. */
export function healthTakeaway(s: { healthy: number; degraded: number; unhealthy: number; unknown: number; circuits_open: number }): string {
  const total = s.healthy + s.degraded + s.unhealthy + s.unknown;
  if (total === 0) return 'No workloads are under health checks yet.';
  const rest = [
    s.degraded ? `${s.degraded} degraded` : '',
    s.unhealthy ? `${s.unhealthy} unhealthy` : '',
    s.unknown ? `${s.unknown} unknown` : '',
    s.circuits_open ? `${s.circuits_open} ${s.circuits_open === 1 ? 'circuit' : 'circuits'} open` : '',
  ].filter(Boolean);
  return `${s.healthy} of ${total} workloads healthy${rest.length ? `; ${rest.join(', ')}` : ''}.`;
}
