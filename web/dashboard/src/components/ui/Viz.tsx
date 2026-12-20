// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { ReactNode } from 'react';
import '../viz/viz.css';
import { useCursor } from '../viz/useCursor';

export interface StripStat {
  label: string;
  value: ReactNode;
  tone?: 'danger' | 'warning' | 'success';
}

/** A slim summary above a table: a few numbers and, optionally, one compact chart. */
export function StatStrip({
  stats,
  children,
  testId,
  label,
}: {
  stats: StripStat[];
  children?: ReactNode;
  testId?: string;
  label: string;
}) {
  return (
    <section className="stat-strip" aria-label={label} data-testid={testId}>
      <dl className="stat-strip-stats">
        {stats.map((s) => (
          <div key={s.label} data-tone={s.tone}>
            <dd>{s.value}</dd>
            <dt>{s.label}</dt>
          </div>
        ))}
      </dl>
      {children ? <div className="stat-strip-chart">{children}</div> : null}
    </section>
  );
}

/** Column chart of counts over time. Decorative: the numbers beside it carry the facts. */
export function BucketBars({
  counts,
  caption,
  tone = 'var(--tone-sky)',
}: {
  counts: number[];
  caption: string;
  tone?: string;
}) {
  const max = Math.max(1, ...counts);
  return (
    <figure className="bucket-bars">
      <div className="bucket-bars-cols" aria-hidden>
        {counts.map((c, i) => (
          <i key={i} style={{ height: `${Math.max(c ? 8 : 3, (c / max) * 100)}%`, background: c ? tone : undefined }} />
        ))}
      </div>
      <figcaption>{caption}</figcaption>
    </figure>
  );
}

/**
 * Horizontal bars for a short ranked list. Every row prints its label and count; the list has a
 * text summary, and the arrow keys move a highlight over the rows with a readout, as hover does.
 */
export function BarList({ rows, label, tone = 'var(--tone-sky)', format = String }: { rows: Array<{ key: string; count: number }>; label: string; tone?: string; format?: (n: number) => string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  const total = rows.reduce((a, r) => a + r.count, 0);
  const cur = useCursor(rows.length);
  const a = cur.active !== null ? rows[cur.active] : null;
  const summary = `${label}: ${rows.map((r) => `${r.key} ${format(r.count)}`).join(', ')}. Total ${format(total)}.`;
  return (
    <div className="bar-list-wrap">
      <ul className="bar-list viz-focus" aria-label={summary} tabIndex={0} onKeyDown={cur.onKeyDown} onBlur={cur.clear} onMouseLeave={cur.clear}>
        {rows.map((r, i) => (
          <li key={r.key} data-active={cur.active === i ? '' : undefined} title={`${r.key}: ${format(r.count)}`} onMouseEnter={() => cur.set(i)}>
            <span>{r.key}</span>
            <span className="bar-list-track" aria-hidden>
              <i style={{ width: `${(r.count / max) * 100}%`, background: tone }} />
            </span>
            <span>{format(r.count)}</span>
          </li>
        ))}
      </ul>
      <p className="viz-readout" aria-hidden>
        {a ? `${a.key}: ${format(a.count)} of ${format(total)} (${Math.round((a.count / Math.max(1, total)) * 100)}%)` : 'Arrow keys or hover for a value.'}
      </p>
    </div>
  );
}
