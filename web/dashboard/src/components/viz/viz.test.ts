// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { createElement } from 'react';
import { countTakeaway, halfCompare } from '../../utils/viz';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import Sparkline from './Sparkline';
import SeverityTrend from './SeverityTrend';
import EventTimeline from './EventTimeline';
import { BarList } from '../ui/Viz';
import Funnel from './Funnel';
import HeatTable from './HeatTable';
import TopologyGraph from './TopologyGraph';
import Integrations from './Integrations';
import Illustration from './Illustrations';
import { approvalFunnel } from '../../utils/viz';
import { INTEGRATIONS, INTEGRATION_NOTE } from '../../config/integrations';
import { ICON_PATHS } from '../../config/integrationIcons';

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe('Sparkline', () => {
  it('is an image with a text summary and a keyboard stop', () => {
    const out = html(createElement(Sparkline, { label: 'Deploys per day', values: [1, 3, 2, 5], floor: 0 }));
    expect(out).toContain('role="img"');
    expect(out).toContain('aria-label="Deploys per day: 4 points, latest 5, low 1, high 5."');
    expect(out).toContain('tabindex="0"');
  });
  it('shows an honest empty state for fewer than two points', () => {
    expect(html(createElement(Sparkline, { label: 'x', values: [3], empty: 'None yet' }))).toContain('None yet');
    expect(html(createElement(Sparkline, { label: 'x', values: [null, null] }))).toContain('viz-empty');
  });
});

describe('SeverityTrend', () => {
  const now = Date.parse('2026-01-02T00:00:00Z');
  const events = [
    { timestamp: '2026-01-01T00:00:00Z', severity: 'critical' },
    { timestamp: '2026-01-01T12:00:00Z', severity: 'warning' },
    { timestamp: '2026-01-02T00:00:00Z', severity: 'info' },
  ];
  it('summarises totals in text and names every severity in the legend', () => {
    const out = html(createElement(SeverityTrend, { events, now }));
    expect(out).toMatch(/1 critical, 1 warning, 1 info/);
    expect(out).toContain('◆');
    expect(out).toContain('▲');
  });
  it('does not draw a chart for one event', () => {
    expect(html(createElement(SeverityTrend, { events: events.slice(0, 1) }))).toContain('severity-trend-empty');
  });
});

describe('EventTimeline', () => {
  it('describes the items and uses a different shape per severity', () => {
    const out = html(
      createElement(EventTimeline, {
        label: 'Changes',
        items: [
          { at: '2026-01-01T00:00:00Z', title: 'a', severity: 'critical' },
          { at: '2026-01-01T01:00:00Z', title: 'b', severity: 'warning' },
          { at: '2026-01-01T02:00:00Z', title: 'c', severity: 'info' },
        ],
      }),
    );
    expect(out).toContain('Changes: 3 items');
    expect(out).toContain('<path class="viz-mark" data-sev="critical"');
    expect(out).toContain('<circle class="viz-mark" data-sev="info"');
  });
  it('says so when empty', () => {
    expect(html(createElement(EventTimeline, { label: 'x', items: [] }))).toContain('timeline-empty');
  });
});

describe('BarList', () => {
  it('prints each row and a text summary, and is one keyboard stop', () => {
    const out = html(createElement(BarList, { label: 'Changes by kind', rows: [{ key: 'deploy', count: 3 }, { key: 'incident', count: 1 }] }));
    expect(out).toContain('aria-label="Changes by kind: deploy 3, incident 1. Total 4."');
    expect(out).toContain('tabindex="0"');
    expect(out).toContain('Arrow keys or hover for a value.');
  });
});

describe('Funnel', () => {
  it('prints counts and percentages', () => {
    const out = html(createElement(Funnel, { label: 'Outcomes', rows: approvalFunnel(['approved', 'rejected']) }));
    expect(out).toContain('aria-label="Outcomes"');
    expect(out).toContain('Rejected');
    expect(out).toContain('50%');
  });
  it('is an empty state with no proposals', () => {
    expect(html(createElement(Funnel, { label: 'x', rows: approvalFunnel([]) }))).toContain('funnel-empty');
  });
});

describe('HeatTable', () => {
  it('is a real table with a caption, scoped headers and text in every cell', () => {
    const out = html(
      createElement(HeatTable, {
        label: 'Workloads',
        rowHeader: 'Cluster',
        rows: ['prod'],
        cols: ['pay'],
        cell: () => ({ state: 'warn' as const, text: '1/2', detail: 'prod, pay: 1 of 2 running' }),
      }),
    );
    expect(out).toContain('<caption class="sr-only">Workloads</caption>');
    expect(out).toContain('scope="row"');
    expect(out).toContain('1/2');
    expect(out).toContain('degraded');
  });
});

describe('TopologyGraph', () => {
  const nodes = [
    { id: 'web', condition: 'running' as const },
    { id: 'db', condition: 'failing' as const },
  ];
  it('gives each node an accessible name with state and dependencies, and a tab stop', () => {
    const out = html(createElement(TopologyGraph, { nodes, edges: [{ from: 'web', to: 'db' }] }));
    expect(out).toContain('aria-label="web, running, depends on db"');
    expect(out).toContain('aria-label="db, failing, no dependencies"');
    expect(out.match(/tabindex="0"/g)).toHaveLength(2);
  });
  it('differs by shape, not only colour', () => {
    const out = html(createElement(TopologyGraph, { nodes, edges: [] }));
    expect(out).toContain('rx="16"');
    expect(out).toMatch(/<path class="topo-shape"/);
  });
});

describe('Integrations', () => {
  const out = html(createElement(Integrations, {}));
  it('names every technology as text and carries the ownership note', () => {
    for (const it of INTEGRATIONS) expect(out).toContain(it.name);
    expect(out).toContain(INTEGRATION_NOTE);
  });
  it('hides logos from assistive tech and uses currentColor only', () => {
    expect(out).not.toMatch(/<svg[^>]*role="img"/);
    expect(out).toContain('fill="currentColor"');
    expect(out).not.toMatch(/#[0-9a-fA-F]{3,6}\b/);
  });
  it('links to a repository doc, never hotlinks an image', () => {
    expect(out).toContain('href="https://github.com/zyvorai/Aether/blob/main/docs/integrations/CLOUD-MATRIX.md"');
    expect(out).not.toContain('<img');
    expect(out).toContain('rel="noopener noreferrer"');
  });
  it('can show a subset', () => {
    const few = html(createElement(Integrations, { ids: ['mcp'] }));
    expect(few).toContain('Model Context Protocol');
    expect(few).not.toContain('Kubernetes');
  });
  it('never lists a vendor without evidence, and every icon key resolves', () => {
    for (const it of INTEGRATIONS) {
      expect(it.evidence.length).toBeGreaterThan(5);
      if (it.icon) expect(ICON_PATHS[it.icon]).toBeTruthy();
    }
    expect(INTEGRATIONS.map((i) => i.id)).not.toContain('aws');
  });
});

describe('Illustration', () => {
  it('is decorative', () => {
    for (const n of ['deploy', 'quiet', 'connect', 'graph'] as const) {
      expect(html(createElement(Illustration, { name: n }))).toContain('aria-hidden="true"');
    }
  });
});

describe('viz.css', () => {
  const css = readFileSync(new URL('./viz.css', import.meta.url), 'utf8');
  it('uses theme tokens only: no raw colours', () => {
    expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(css).not.toMatch(/\brgba?\(/);
  });
  it('lets wide content wrap or scroll inside its box at 320px', () => {
    expect(css).toMatch(/\.integration-list\s*\{[^}]*flex-wrap: wrap/);
    expect(css).toMatch(/\.integration-chip\s*\{[^}]*max-width: 100%/);
    expect(css).toMatch(/\.viz-heat-wrap\s*\{[^}]*overflow-x: auto/);
    expect(css).toMatch(/\.topo\s*\{[^}]*overflow-x: auto/);
  });
});

describe('takeaways and axes', () => {
  it('compares the newer half of a series with the older half', () => {
    expect(halfCompare([1, 1, 3, 3])).toEqual({ older: 2, newer: 6, direction: 'up' });
    expect(halfCompare([4, 4, 1, 0])?.direction).toBe('down');
    expect(halfCompare([2, 2, 2, 2])?.direction).toBe('flat');
    expect(halfCompare([1, 2, 3])).toBeNull();
  });

  it('says what a count series shows, and says so when there is nothing', () => {
    expect(countTakeaway([0, 0, 0, 0], 'deploys')).toBe('No deploys in 4 days.');
    expect(countTakeaway([1, 0, 2, 3], 'deploys')).toBe('6 deploys in 4 days; the last 2 days had 5, up from 1 in the 2 before.');
    expect(countTakeaway([2, 2], 'incidents')).toBe('4 incidents in 2 days.');
  });

  it('prints the first and last label under a sparkline and a takeaway over a severity chart', () => {
    const spark = renderToStaticMarkup(createElement(Sparkline, { label: 'x', values: [1, 2, 3], pointLabels: ['Dec 1', 'Dec 2', 'Dec 3'], floor: 0 }));
    expect(spark).toContain('Dec 1');
    expect(spark).toContain('Dec 3');
    expect(spark).toContain('0 to 3');
    const t = Date.now();
    const events = [
      { timestamp: new Date(t - 3600_000).toISOString(), severity: 'critical' },
      { timestamp: new Date(t).toISOString(), severity: 'info' },
    ];
    const sev = renderToStaticMarkup(createElement(SeverityTrend, { events, now: t }));
    expect(sev).toContain('1 of 2 events (50%) were critical.');
    expect(sev).toContain('tallest bar');
  });
});
