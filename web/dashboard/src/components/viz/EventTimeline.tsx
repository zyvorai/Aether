// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import { severityOf, type Sev } from '../../utils/viz';
import { useCursor } from './useCursor';

export interface TimelineItem {
  at: string;
  title: string;
  severity: string;
  /** Short kind such as "deploy" or "incident"; printed in the readout. */
  kind?: string;
}

const LANES: { key: Sev; label: string }[] = [
  { key: 'critical', label: 'Critical' },
  { key: 'warning', label: 'Warning' },
  { key: 'info', label: 'Info' },
];

function Mark({ sev, x, y, active }: { sev: Sev; x: number; y: number; active: boolean }) {
  const r = active ? 6.5 : 5;
  const cls = 'viz-mark';
  if (sev === 'critical') return <path className={cls} data-sev={sev} d={`M${x} ${y - r - 1} L${x + r + 1} ${y} L${x} ${y + r + 1} L${x - r - 1} ${y} Z`} />;
  if (sev === 'warning') return <path className={cls} data-sev={sev} d={`M${x} ${y - r} L${x + r} ${y + r - 1} L${x - r} ${y + r - 1} Z`} />;
  return <circle className={cls} data-sev={sev} cx={x} cy={y} r={r - 0.5} />;
}

/**
 * Items on a time axis in one lane per severity. Shapes differ per severity
 * (diamond, triangle, circle) so the lane and the colour are never the only cue.
 */
export default function EventTimeline({ items, label, testId, empty = 'Nothing recorded in this period.' }: { items: readonly TimelineItem[]; label: string; testId?: string; empty?: string }) {
  const rows = items
    .map((it) => ({ ...it, ms: Date.parse(it.at), sev: severityOf(it.severity) }))
    .filter((it) => Number.isFinite(it.ms))
    .sort((a, b) => a.ms - b.ms);
  const cursor = useCursor(rows.length);
  if (rows.length === 0) {
    return (
      <p className="viz-empty" data-testid="timeline-empty">
        {empty}
      </p>
    );
  }
  const W = 600;
  const LANE_H = 26;
  const LEFT = 8;
  const H = LANES.length * LANE_H + 4;
  const start = rows[0].ms;
  const end = rows[rows.length - 1].ms;
  const span = Math.max(1, end - start);
  const x = (ms: number) => LEFT + 6 + ((ms - start) / span) * (W - LEFT - 12);
  const y = (s: Sev) => 2 + LANES.findIndex((l) => l.key === s) * LANE_H + LANE_H / 2;
  const a = cursor.active;
  const cur = a !== null ? rows[a] : null;
  const counts = LANES.map((l) => `${rows.filter((r) => r.sev === l.key).length} ${l.label.toLowerCase()}`).join(', ');
  const summary = `${label}: ${rows.length} items from ${new Date(start).toLocaleString()} to ${new Date(end).toLocaleString()}; ${counts}.`;
  return (
    <figure className="viz-timeline" data-testid={testId}>
      <div className="viz-timeline-lanes" aria-hidden>
        {LANES.map((l) => (
          <span key={l.key} data-sev={l.key}>
            {l.label}
          </span>
        ))}
      </div>
      <div role="img" aria-label={summary} tabIndex={0} className="viz-focus viz-timeline-plot" onKeyDown={cursor.onKeyDown} onBlur={cursor.clear} onMouseLeave={cursor.clear}>
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" preserveAspectRatio="none" aria-hidden focusable="false">
          {LANES.map((l, i) => (
            <line key={l.key} x1={0} x2={W} y1={2 + i * LANE_H + LANE_H / 2} y2={2 + i * LANE_H + LANE_H / 2} className="viz-grid" vectorEffect="non-scaling-stroke" />
          ))}
          {rows.map((r, i) => (
            <g key={i} onMouseEnter={() => cursor.set(i)}>
              <Mark sev={r.sev} x={x(r.ms)} y={y(r.sev)} active={a === i} />
            </g>
          ))}
        </svg>
      </div>
      <div className="viz-axis" aria-hidden>
        <span>{new Date(start).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>
        <span>{new Date(end).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</span>
      </div>
      <figcaption className="viz-readout" aria-live="polite">
        {cur ? `${cur.sev}${cur.kind ? ` ${cur.kind}` : ''}: ${cur.title}, ${new Date(cur.ms).toLocaleString()}` : 'Use the arrow keys to read each item.'}
      </figcaption>
    </figure>
  );
}
