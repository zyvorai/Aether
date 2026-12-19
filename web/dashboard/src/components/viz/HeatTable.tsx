// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';

export type HeatState = 'ok' | 'warn' | 'bad' | 'none';
export interface HeatCell {
  state: HeatState;
  /** Text inside the cell, e.g. "3/4". */
  text: string;
  /** Spoken in full, e.g. "prod, payments: 3 of 4 running". */
  detail: string;
}

const GLYPH: Record<HeatState, string> = { ok: '✓', warn: '▲', bad: '◆', none: '·' };
const WORD: Record<HeatState, string> = { ok: 'healthy', warn: 'degraded', bad: 'failing', none: 'empty' };

/**
 * A real table, so screen readers get rows and columns. Every cell prints its
 * count and a glyph; the tint only adds to it.
 */
export default function HeatTable({ rowHeader, rows, cols, cell, label, testId }: { rowHeader: string; rows: string[]; cols: string[]; cell: (r: string, c: string) => HeatCell; label: string; testId?: string }) {
  if (rows.length === 0 || cols.length === 0) return <p className="viz-empty">Nothing to map yet.</p>;
  return (
    <div className="viz-heat-wrap" data-testid={testId}>
      <table className="viz-heat">
        <caption className="sr-only">{label}</caption>
        <thead>
          <tr>
            <th scope="col">{rowHeader}</th>
            {cols.map((c) => (
              <th key={c} scope="col" title={c}>
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" title={r}>
                {r}
              </th>
              {cols.map((c) => {
                const x = cell(r, c);
                return (
                  <td key={c} data-state={x.state} title={`${x.detail}`}>
                    <span aria-hidden>{GLYPH[x.state]}</span> {x.text}
                    <span className="sr-only">
                      {' '}
                      {x.detail}, {WORD[x.state]}
                    </span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="viz-legend" aria-hidden>
        <li data-state="ok">✓ All running</li>
        <li data-state="warn">▲ Some not running</li>
        <li data-state="bad">◆ Failing</li>
        <li data-state="none">· None</li>
      </ul>
    </div>
  );
}
