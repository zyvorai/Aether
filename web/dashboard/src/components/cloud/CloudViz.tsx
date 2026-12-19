// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import '../viz/viz.css';
import './cloud.css';
import { useCursor } from '../viz/useCursor';
import { PROVIDER_META, providerName, type HeatMatrix, type ProviderId } from '../../utils/cloud';

/** A small shape per provider so a provider is never told apart by colour alone. */
export function ProviderMark({ provider, size = 12 }: { provider: ProviderId; size?: number }) {
  const { tone, shape } = PROVIDER_META[provider];
  const c = 6;
  let el;
  switch (shape) {
    case 'circle': el = <circle cx={c} cy={c} r={5} fill="currentColor" />; break;
    case 'square': el = <rect x={1.5} y={1.5} width={9} height={9} fill="currentColor" />; break;
    case 'triangle': el = <path d="M6 1 11 11H1Z" fill="currentColor" />; break;
    case 'diamond': el = <path d="M6 .5 11.5 6 6 11.5.5 6Z" fill="currentColor" />; break;
    case 'hexagon': el = <path d="M3 1h6l3 5-3 5H3L0 6Z" fill="currentColor" />; break;
    case 'plus': el = <path d="M4.5 1h3v3.5H11v3H7.5V11h-3V7.5H1v-3h3.5Z" fill="currentColor" />; break;
    case 'ring': el = <circle cx={c} cy={c} r={4.25} fill="none" stroke="currentColor" strokeWidth={2} />; break;
    default: el = <path d="M1 4.5h10v3H1Z" fill="currentColor" />;
  }
  return (
    <svg className="cloud-mark" width={size} height={size} viewBox="0 0 12 12" aria-hidden focusable="false" style={{ color: tone }}>
      {el}
    </svg>
  );
}

export interface Segment {
  key: string;
  label: string;
  value: number;
  /** CSS colour (a theme token). */
  tone: string;
  provider?: ProviderId;
}

/**
 * One stacked bar. A text summary names every segment; the arrow keys step
 * through segments and the readout prints the active one, as hover does.
 */
export function StackBar({ title, unit, segments, empty = 'Nothing to show yet.', testId }: { title: string; unit: string; segments: Segment[]; empty?: string; testId?: string }) {
  const live = segments.filter((s) => s.value > 0);
  const total = live.reduce((a, s) => a + s.value, 0);
  const cur = useCursor(live.length);
  if (total === 0) return <p className="viz-empty">{empty}</p>;
  const summary = `${title}: ${live.map((s) => `${s.label} ${s.value} (${Math.round((s.value / total) * 100)}%)`).join(', ')}. Total ${total} ${unit}.`;
  const a = cur.active !== null ? live[cur.active] : null;
  return (
    <figure className="cloud-stack" data-testid={testId}>
      <div role="img" aria-label={summary} tabIndex={0} className="viz-focus cloud-stack-bar" onKeyDown={cur.onKeyDown} onBlur={cur.clear}>
        {live.map((s, i) => (
          <i key={s.key} style={{ flexGrow: s.value, background: s.tone }} data-active={cur.active === i ? '' : undefined} onMouseEnter={() => cur.set(i)} onMouseLeave={cur.clear} />
        ))}
      </div>
      <p className="viz-readout" aria-hidden>
        {a ? `${a.label}: ${a.value} ${unit} (${Math.round((a.value / total) * 100)}%)` : 'Arrow keys or hover for a value.'}
      </p>
      <ul className="viz-legend">
        {live.map((s) => (
          <li key={s.key}>
            {s.provider ? <ProviderMark provider={s.provider} /> : <i className="cloud-swatch" style={{ background: s.tone }} aria-hidden />} {s.label} <b>{s.value}</b>
          </li>
        ))}
      </ul>
    </figure>
  );
}

export interface MetricRow {
  key: string;
  label: string;
  provider?: ProviderId;
  value: number;
  /** Printed text carrying the facts (the bar is only a size cue). */
  text: string;
  tone?: string;
}

/** Ranked rows: label, bar scaled to the largest value, then the numbers as text. */
export function MetricBars({ rows, label, testId }: { rows: MetricRow[]; label: string; testId?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="cloud-rows" aria-label={label} data-testid={testId}>
      {rows.map((r) => (
        <li key={r.key}>
          <span className="cloud-rows-label" title={r.label}>
            {r.provider ? <ProviderMark provider={r.provider} /> : null} {r.label}
          </span>
          <span className="cloud-rows-track" aria-hidden>
            <i style={{ width: `${(r.value / max) * 100}%`, background: r.tone ?? (r.provider ? PROVIDER_META[r.provider].tone : 'var(--tone-sky)') }} />
          </span>
          <span className="cloud-rows-text">{r.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Region x provider node counts. A real table; each cell prints its count and tints by share of the maximum. */
export function RegionHeat({ matrix, testId }: { matrix: HeatMatrix; testId?: string }) {
  if (matrix.regions.length === 0) return <p className="viz-empty">No nodes to map yet.</p>;
  return (
    <div className="viz-heat-wrap cloud-heat-host" data-testid={testId}>
      <table className="viz-heat cloud-heat">
        <caption className="sr-only">Nodes by region and provider</caption>
        <thead>
          <tr>
            <th scope="col">Region</th>
            {matrix.providers.map((p) => (
              <th key={p} scope="col" title={providerName(p)}>
                <ProviderMark provider={p} /> {providerName(p)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {matrix.regions.map((r) => (
            <tr key={r}>
              <th scope="row" title={r}>{r}</th>
              {matrix.providers.map((p) => {
                const n = matrix.count(r, p);
                return (
                  <td key={p} data-empty={n === 0 ? '' : undefined} style={n ? { ['--share' as string]: `${Math.max(12, Math.round((n / matrix.max) * 60))}%` } : undefined} title={`${r}, ${providerName(p)}: ${n} nodes`}>
                    {n === 0 ? <span aria-hidden>·</span> : n}
                    <span className="sr-only">{`${r}, ${providerName(p)}: ${n} nodes`}</span>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
