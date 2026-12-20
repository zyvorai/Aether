// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import { bucketIndexes, severityOf, type Sev } from '../../utils/viz';
import { useCursor } from './useCursor';

const SEVS: { key: Sev; label: string; glyph: string }[] = [
  { key: 'critical', label: 'Critical', glyph: '◆' },
  { key: 'warning', label: 'Warning', glyph: '▲' },
  { key: 'info', label: 'Info', glyph: '●' },
];

export interface DatedSeverity {
  timestamp: string;
  severity: string;
}

function fmt(ms: number, span: number): string {
  const d = new Date(ms);
  return span > 2 * 86_400_000 ? d.toLocaleDateString([], { month: 'short', day: 'numeric' }) : d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

/**
 * Stacked columns of events per time bucket, critical at the bottom. The range
 * is the span of the events handed in, so a chart never claims time it has no
 * events for. Each severity has its own glyph in the legend and the readout.
 */
export default function SeverityTrend({ events, buckets = 24, now = Date.now(), testId }: { events: readonly DatedSeverity[]; buckets?: number; now?: number; testId?: string }) {
  const times = events.map((e) => Date.parse(e.timestamp)).filter(Number.isFinite);
  const cursor = useCursor(buckets);
  if (times.length < 2) {
    return (
      <p className="viz-empty" data-testid="severity-trend-empty">
        Not enough events yet to show a trend.
      </p>
    );
  }
  const start = Math.min(...times);
  const end = Math.max(Math.max(...times), Math.min(now, Math.max(...times) + 1));
  const b = bucketIndexes(events.map((e) => e.timestamp), start, end, buckets);
  const cols = b.buckets.map((bk) => {
    const counts: Record<Sev, number> = { critical: 0, warning: 0, info: 0 };
    for (const i of bk.items) counts[severityOf(events[i].severity)] += 1;
    return { ...bk, counts, total: bk.items.length };
  });
  const max = Math.max(1, ...cols.map((c) => c.total));
  const span = end - start;
  const totals = SEVS.map((s) => ({ ...s, n: cols.reduce((sum, c) => sum + c.counts[s.key], 0) }));
  const summary = `Events over time, ${fmt(start, span)} to ${fmt(end, span)}: ${totals.map((t) => `${t.n} ${t.label.toLowerCase()}`).join(', ')}. Busiest period had ${max}.`;
  const total = totals.reduce((t, x) => t + x.n, 0);
  const crit = totals[0].n;
  const takeaway =
    crit === 0
      ? `${total} events, none critical.`
      : `${crit} of ${total} events (${Math.round((crit / total) * 100)}%) were critical.`;
  const a = cursor.active;
  const readout =
    a === null
      ? 'Use the arrow keys to read each period.'
      : `${fmt(cols[a].from, span)} to ${fmt(cols[a].to, span)}: ${SEVS.map((s) => `${cols[a].counts[s.key]} ${s.label.toLowerCase()}`).join(', ')}`;
  return (
    <figure className="viz-trend" data-testid={testId}>
      <p className="viz-takeaway" data-testid="severity-takeaway">{takeaway}</p>
      <div role="img" aria-label={summary} tabIndex={0} className="viz-focus viz-trend-cols" onKeyDown={cursor.onKeyDown} onBlur={cursor.clear} onMouseLeave={cursor.clear}>
        {cols.map((c, i) => (
          <span key={i} className="viz-trend-col" data-active={a === i || undefined} onMouseEnter={() => cursor.set(i)} aria-hidden>
            {c.total === 0 ? <i className="viz-trend-zero" /> : null}
            {SEVS.map((s) =>
              c.counts[s.key] ? <i key={s.key} data-sev={s.key} style={{ height: `${(c.counts[s.key] / max) * 100}%` }} /> : null,
            )}
          </span>
        ))}
      </div>
      <div className="viz-axis" aria-hidden>
        <span>{fmt(start, span)}</span>
        <span>tallest bar: {max} {max === 1 ? 'event' : 'events'}</span>
        <span>{fmt(end, span)}</span>
      </div>
      <ul className="viz-legend" aria-label="Legend">
        {totals.map((t) => (
          <li key={t.key} data-sev={t.key}>
            <span aria-hidden>{t.glyph}</span> {t.label} <b>{t.n}</b>
          </li>
        ))}
      </ul>
      <figcaption className="viz-readout" aria-live="polite">
        {readout}
      </figcaption>
    </figure>
  );
}
