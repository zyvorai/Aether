// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import './viz.css';
import { useState } from 'react';
import { layerGraph } from '../../utils/viz';
import type { WorkloadCondition } from '../../utils/workloadStatus';

const SHAPE_WORD: Record<WorkloadCondition, string> = { running: 'running', degraded: 'degraded', failing: 'failing', stopped: 'stopped', unknown: 'state unknown' };
const GLYPH: Record<WorkloadCondition, string> = { running: '✓', degraded: '!', failing: '✕', stopped: '■', unknown: '?' };

const COL_W = 150;
const ROW_H = 54;
const NODE_W = 124;
const NODE_H = 32;

function Shape({ cond, x, y }: { cond: WorkloadCondition; x: number; y: number }) {
  // Rounded rect = running, hexagon-ish cut = degraded, diamond ends = failing, dashed = stopped/unknown.
  const l = x - NODE_W / 2;
  const r = x + NODE_W / 2;
  const t = y - NODE_H / 2;
  const b = y + NODE_H / 2;
  const cut = 9;
  if (cond === 'failing') return <path className="topo-shape" d={`M${l + cut} ${t} H${r - cut} L${r} ${y} L${r - cut} ${b} H${l + cut} L${l} ${y} Z`} />;
  if (cond === 'degraded') return <path className="topo-shape" d={`M${l + cut} ${t} H${r - cut} L${r} ${t + cut} V${b - cut} L${r - cut} ${b} H${l + cut} L${l} ${b - cut} V${t + cut} Z`} />;
  return <rect className="topo-shape" x={l} y={t} width={NODE_W} height={NODE_H} rx={cond === 'running' ? 16 : 6} />;
}

export interface TopoNode {
  id: string;
  condition: WorkloadCondition;
  /** Shown to assistive tech after the name and state, e.g. "Podman". */
  extra?: string;
}

/**
 * Layered dependency graph, dependencies on the left. Each node differs in
 * outline (pill, notched, diamond-ended, dashed) as well as colour, prints its
 * state glyph, and is a tab stop; focusing one highlights what it touches.
 */
export default function TopologyGraph({ nodes, edges, onOpen, highlight, highlightTestId }: { nodes: TopoNode[]; edges: { from: string; to: string }[]; onOpen?: (id: string) => void; highlight?: string; highlightTestId?: string }) {
  const [focus, setFocus] = useState<string | null>(null);
  if (nodes.length === 0) return <p className="viz-empty">No workloads in the graph.</p>;
  const ids = nodes.map((n) => n.id);
  const { layer, layers } = layerGraph(ids, edges);
  const cols = layers.length;
  const rows = Math.max(1, ...layers.map((l) => l.length));
  const W = cols * COL_W + 20;
  const H = rows * ROW_H + 10;
  const pos = new Map<string, { x: number; y: number }>();
  layers.forEach((l, ci) => {
    const off = ((rows - l.length) * ROW_H) / 2;
    l.forEach((id, ri) => pos.set(id, { x: 10 + COL_W / 2 + ci * COL_W, y: 5 + off + ri * ROW_H + ROW_H / 2 }));
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const valid = edges.filter((e) => pos.has(e.from) && pos.has(e.to) && e.from !== e.to);
  const touching = (id: string) => new Set([id, ...valid.filter((e) => e.from === id || e.to === id).flatMap((e) => [e.from, e.to])]);
  const lit = focus ? touching(focus) : null;
  const summary = `Dependency graph: ${nodes.length} workloads, ${valid.length} dependencies, ${cols} layers. Dependencies are on the left.`;
  void layer;
  return (
    <div className="topo" data-testid="topology-graph">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ minWidth: Math.min(W, 340), maxWidth: W }} role="group" aria-label={summary}>
        <defs>
          <marker id="topo-arrow" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
            <path d="M0 0 L8 4 L0 8 Z" className="topo-arrowhead" />
          </marker>
        </defs>
        {valid.map((e, i) => {
          const a = pos.get(e.from)!;
          const b = pos.get(e.to)!;
          // from depends on to: draw from the dependency (left) to the dependent.
          const x1 = b.x + NODE_W / 2;
          const x2 = a.x - NODE_W / 2 - 2;
          const dim = lit && !(lit.has(e.from) && lit.has(e.to));
          return <path key={i} className="topo-edge" data-dim={dim || undefined} d={`M${x1} ${b.y} C${x1 + 24} ${b.y} ${x2 - 24} ${a.y} ${x2} ${a.y}`} markerEnd="url(#topo-arrow)" />;
        })}
        {nodes.map((n) => {
          const p = pos.get(n.id)!;
          const dependsOn = valid.filter((e) => e.from === n.id).map((e) => e.to);
          const label = `${n.id}, ${SHAPE_WORD[n.condition]}${n.extra ? `, ${n.extra}` : ''}${dependsOn.length ? `, depends on ${dependsOn.join(', ')}` : ', no dependencies'}`;
          return (
            <g
              key={n.id}
              className="topo-node"
              data-cond={n.condition}
              data-dim={lit && !lit.has(n.id) ? true : undefined}
              data-hl={highlight === n.id || undefined}
              data-testid={highlight === n.id ? highlightTestId : undefined}
              tabIndex={0}
              role={onOpen ? 'button' : 'img'}
              aria-label={label}
              onFocus={() => setFocus(n.id)}
              onBlur={() => setFocus(null)}
              onMouseEnter={() => setFocus(n.id)}
              onMouseLeave={() => setFocus(null)}
              onClick={() => onOpen?.(n.id)}
              onKeyDown={(e) => {
                if (onOpen && (e.key === 'Enter' || e.key === ' ')) {
                  e.preventDefault();
                  onOpen(n.id);
                }
              }}
            >
              <Shape cond={n.condition} x={p.x} y={p.y} />
              <text className="topo-glyph" x={p.x - NODE_W / 2 + 14} y={p.y + 4} aria-hidden>
                {GLYPH[n.condition]}
              </text>
              <text className="topo-label" x={p.x - NODE_W / 2 + 26} y={p.y + 4} aria-hidden>
                {byId.get(n.id)!.id.length > 13 ? `${n.id.slice(0, 12)}…` : n.id}
              </text>
            </g>
          );
        })}
      </svg>
      <ul className="viz-legend" aria-label="Legend">
        <li>✓ Running (pill)</li>
        <li>! Degraded (notched)</li>
        <li>✕ Failing (pointed)</li>
        <li>■ Stopped, ? Unknown (square)</li>
      </ul>
    </div>
  );
}
