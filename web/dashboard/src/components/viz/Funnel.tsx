// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import type { FunnelRow } from '../../utils/viz';

const TONE: Record<string, string> = {
  proposed: 'primary',
  approved: 'success',
  failed: 'danger',
  rejected: 'muted',
  expired: 'muted',
  pending: 'warning',
};
const GLYPH: Record<string, string> = { proposed: '●', approved: '✓', failed: '✕', rejected: '–', expired: '⌛', pending: '…' };

/** Horizontal bars of what became of every proposal. Counts and percentages are printed. */
export default function Funnel({ rows, label, testId }: { rows: FunnelRow[]; label: string; testId?: string }) {
  const total = rows[0]?.count ?? 0;
  if (total === 0) return <p className="viz-empty" data-testid="funnel-empty">No proposals yet, so there is no funnel to draw.</p>;
  return (
    <ul className="viz-funnel" aria-label={label} data-testid={testId}>
      {rows.map((r) => (
        <li key={r.key} data-tone={TONE[r.key]}>
          <span className="viz-funnel-label">
            <span aria-hidden>{GLYPH[r.key]}</span> {r.label}
          </span>
          <span className="viz-funnel-track" aria-hidden>
            <i style={{ width: `${r.count ? Math.max(2, r.percent) : 0}%` }} />
          </span>
          <span className="viz-funnel-n">
            {r.count}
            <small> {r.percent}%</small>
          </span>
        </li>
      ))}
    </ul>
  );
}
