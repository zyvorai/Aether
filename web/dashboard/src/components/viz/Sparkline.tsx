// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import { linePath, summarise } from '../../utils/viz';
import { useCursor } from './useCursor';

export type VizTone = 'primary' | 'success' | 'warning' | 'danger' | 'muted';

interface SparklineProps {
  /** What the series measures, e.g. "Deploys per day". Used in the accessible summary. */
  label: string;
  values: readonly (number | null)[];
  /** One text per point, e.g. the day. Printed in the readout. */
  pointLabels?: readonly string[];
  /** Appended to numbers in the summary and readout, e.g. " min". */
  unit?: string;
  tone?: VizTone;
  height?: number;
  /** Fix the bottom of the scale (counts start at 0). */
  floor?: number;
  empty?: string;
  /** Per point, how many of something happened (e.g. deploys). Points with a count above 0 get a marker. */
  markers?: readonly number[];
  /** What a marker stands for, singular: "deploy". */
  markerLabel?: string;
}

/**
 * A small line with an area and a marker on the latest point. The graphic is a
 * single image with a text summary; arrow keys read each point into a caption.
 */
export default function Sparkline({ label, values, pointLabels, unit = '', tone = 'primary', height = 40, floor, empty = 'Not enough data yet.', markers, markerLabel = 'event' }: SparklineProps) {
  const cursor = useCursor(values.length);
  const s = summarise(values);
  if (s.points < 2) {
    return (
      <p className="viz-empty" data-testid="sparkline-empty">
        {empty}
      </p>
    );
  }
  const W = 160;
  const { line, area, points } = linePath(values, W, height, 4, floor);
  const last = (() => {
    for (let i = points.length - 1; i >= 0; i--) if (points[i]) return { p: points[i]!, i };
    return null;
  })();
  const at = cursor.active;
  const sel = at !== null ? points[at] : null;
  const readout =
    at !== null
      ? `${pointLabels?.[at] ?? `Point ${at + 1}`}: ${values[at] === null ? 'no data' : `${values[at]}${unit}`}${markers && markers[at] > 0 ? `; ${markers[at]} ${markerLabel}${markers[at] === 1 ? '' : 's'}` : ''}`
      : `Latest ${s.latest}${unit}. Low ${s.min}${unit}, high ${s.max}${unit}. Use the arrow keys to read each point.`;
  const marked = markers ? markers.map((m, i) => (m > 0 ? i : -1)).filter((i) => i >= 0) : [];
  const markNote = marked.length ? ` ${marked.length} ${marked.length === 1 ? 'day' : 'days'} had a ${markerLabel}.` : '';
  const summary = `${label}: ${s.points} points, latest ${s.latest}${unit}, low ${s.min}${unit}, high ${s.max}${unit}.${markNote}`;
  const first = pointLabels?.[0];
  const lastLabel = pointLabels?.[values.length - 1];
  return (
    <figure className="viz-spark" data-tone={tone} data-marked={marked.length ? true : undefined}>
      <div
        style={{ height }}
        role="img"
        aria-label={summary}
        tabIndex={0}
        className="viz-focus"
        onKeyDown={cursor.onKeyDown}
        onBlur={cursor.clear}
        onMouseLeave={cursor.clear}
        onMouseMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const i = Math.round(((e.clientX - r.left) / r.width) * (values.length - 1));
          cursor.set(Math.max(0, Math.min(values.length - 1, i)));
        }}
      >
        <svg viewBox={`0 0 ${W} ${height}`} preserveAspectRatio="none" style={{ width: '100%', height }} aria-hidden focusable="false">
          {area ? <path d={area} className="viz-area" /> : null}
          <path d={line} className="viz-line" vectorEffect="non-scaling-stroke" />
        </svg>
        {points.map((p, i) =>
          p && values[i - 1] == null && values[i + 1] == null && i !== last?.i ? (
            <i key={i} className="viz-dot viz-dot-lone" style={{ left: `${(p.x / W) * 100}%`, top: `${(p.y / height) * 100}%` }} aria-hidden />
          ) : null,
        )}
        {last ? (
          <i
            className="viz-dot"
            style={{ left: `${(last.p.x / W) * 100}%`, top: `${(last.p.y / height) * 100}%` }}
            aria-hidden
          />
        ) : null}
        {marked.map((i) => (points[i] ? <i key={`m${i}`} className="viz-marker" style={{ left: `${(points[i]!.x / W) * 100}%` }} aria-hidden>▲</i> : null))}
        {sel ? <i className="viz-dot viz-dot-active" style={{ left: `${(sel.x / W) * 100}%`, top: `${(sel.y / height) * 100}%` }} aria-hidden /> : null}
      </div>
      {first && lastLabel ? (
        <div className="viz-axis" aria-hidden>
          <span>{first}</span>
          <span>
            {floor === undefined ? `low ${s.min}${unit}` : `0 to ${s.max}${unit}`}
          </span>
          <span>{lastLabel}</span>
        </div>
      ) : null}
      {marked.length ? <p className="viz-key">▲ a day with a {markerLabel}</p> : null}
      <figcaption className="viz-readout" aria-live="polite">
        {readout}
      </figcaption>
    </figure>
  );
}

/** A labelled number with a sparkline: one KPI that shows its own trend. */
export function TrendTile({
  title,
  value,
  note,
  takeaway,
  children,
  testId,
}: {
  title: string;
  value: string;
  note?: string;
  /** One sentence that says what the chart shows; printed above it. */
  takeaway?: string;
  children: React.ReactNode;
  testId?: string;
}) {
  return (
    <section className="viz-tile" aria-label={title} data-testid={testId}>
      <header>
        <h3>{title}</h3>
        <strong>{value}</strong>
      </header>
      {takeaway ? <p className="viz-takeaway">{takeaway}</p> : null}
      {children}
      {note ? <p className="viz-note">{note}</p> : null}
    </section>
  );
}
