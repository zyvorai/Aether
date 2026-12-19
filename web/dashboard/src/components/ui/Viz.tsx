// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { ReactNode } from 'react';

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

/** Horizontal bars for a short ranked list. */
export function BarList({ rows, tone = 'var(--tone-sky)' }: { rows: Array<{ key: string; count: number }>; tone?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.count));
  return (
    <ul className="bar-list">
      {rows.map((r) => (
        <li key={r.key}>
          <span>{r.key}</span>
          <span className="bar-list-track">
            <i style={{ width: `${(r.count / max) * 100}%`, background: tone }} />
          </span>
          <span>{r.count}</span>
        </li>
      ))}
    </ul>
  );
}
