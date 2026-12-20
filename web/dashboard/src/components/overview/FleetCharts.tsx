// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useEffect, useMemo, useState } from 'react';
import type { Event, WorkloadResponse } from '../../types/api';
import type { ChangeFeed, IncidentList } from '../../types/operator';
import { apiFetchSettled } from '../../utils/api';
import { workloadCondition } from '../../utils/workloadStatus';
import { bucketIndexes, countTakeaway, heatGrid, meanPerBucket } from '../../utils/viz';
import Sparkline, { TrendTile } from '../viz/Sparkline';
import SeverityTrend from '../viz/SeverityTrend';
import HeatTable from '../viz/HeatTable';

const DAY = 86_400_000;
const DAYS = 14;

const dayLabel = (start: number, i: number) => new Date(start + i * DAY).toLocaleDateString([], { month: 'short', day: 'numeric' });

/**
 * What the last two weeks looked like: deploys and incidents per day, how long recoveries took,
 * events by severity, and where workloads sit. Series come from the change feed, the incident
 * log and the event list; a source that fails to load says so instead of drawing zeros.
 */
export default function FleetCharts({ workloads, events, refreshKey = 0 }: { workloads: WorkloadResponse[] | null; events: Event[] | null; refreshKey?: number }) {
  const [changes, setChanges] = useState<ChangeFeed | null | 'failed'>(null);
  const [incidents, setIncidents] = useState<IncidentList | null | 'failed'>(null);

  useEffect(() => {
    let live = true;
    void Promise.all([apiFetchSettled<ChangeFeed>(`/changes?since=${DAYS}d&limit=1000`), apiFetchSettled<IncidentList>('/incidents')]).then(([c, i]) => {
      if (!live) return;
      setChanges(c.ok ? c.data : 'failed');
      setIncidents(i.ok ? i.data : 'failed');
    });
    return () => {
      live = false;
    };
  }, [refreshKey]);

  const end = useMemo(() => Date.now(), [changes, incidents]); // eslint-disable-line react-hooks/exhaustive-deps -- one clock per load
  const start = end - DAYS * DAY;
  const labels = useMemo(() => Array.from({ length: DAYS }, (_, i) => dayLabel(start, i)), [start]);

  const deploys = useMemo(() => {
    if (!changes || changes === 'failed') return null;
    const dep = changes.changes.filter((c) => c.kind === 'deploy');
    return bucketIndexes(dep.map((c) => c.at), start, end, DAYS).buckets.map((b) => b.items.length);
  }, [changes, start, end]);

  const opened = useMemo(() => {
    if (!incidents || incidents === 'failed') return null;
    return bucketIndexes(incidents.incidents.map((i) => i.opened_at), start, end, DAYS).buckets.map((b) => b.items.length);
  }, [incidents, start, end]);

  const mttr = useMemo(() => {
    if (!incidents || incidents === 'failed') return null;
    const done = incidents.incidents.filter((i) => i.resolved_at && i.resolution === 'recovered').map((i) => ({ at: i.resolved_at!, value: i.duration_secs / 60 }));
    return meanPerBucket(done, start, end, DAYS).map((v) => (v === null ? null : Math.round(v * 10) / 10));
  }, [incidents, start, end]);

  const sum = (a: number[] | null) => (a ? a.reduce((x, y) => x + y, 0) : null);
  const loading = changes === null || incidents === null;
  const grid = useMemo(() => (workloads ? heatGrid(workloads, (s) => workloadCondition(s)) : null), [workloads]);

  return (
    <section className="space-y-3" aria-label="Trends" data-testid="overview-trends">
      <div className="viz-tiles">
        <TrendTile title={`Deploys per day, ${DAYS} days`} value={loading ? '…' : deploys ? String(sum(deploys)) : '—'} note="Only deploys made through Aether are recorded." takeaway={deploys ? countTakeaway(deploys, 'deploys') : undefined} testId="trend-deploys">
          {loading ? <p className="viz-empty">Loading…</p> : deploys ? <Sparkline label="Deploys per day" values={deploys} pointLabels={labels} floor={0} empty="No deploys recorded in this period." /> : <p className="viz-empty">The change feed could not be loaded.</p>}
        </TrendTile>
        <TrendTile title={`Incidents opened per day`} value={loading ? '…' : opened ? String(sum(opened)) : '—'} takeaway={opened ? countTakeaway(opened, 'incidents') : undefined} testId="trend-incidents">
          {loading ? <p className="viz-empty">Loading…</p> : opened ? <Sparkline label="Incidents opened per day" values={opened} pointLabels={labels} floor={0} tone="danger" markers={deploys ?? undefined} markerLabel="deploy" empty="No incidents in this period." /> : <p className="viz-empty">The incident log could not be loaded.</p>}
        </TrendTile>
        <TrendTile title="Time to recover (mean, minutes)" value={loading ? '…' : incidents && incidents !== 'failed' && incidents.recovery.mean_minutes !== null ? `${Math.round(incidents.recovery.mean_minutes)} min` : '—'} note="Days without a recovery are gaps, not zeros." testId="trend-mttr">
          {loading ? <p className="viz-empty">Loading…</p> : mttr ? <Sparkline label="Mean minutes to recover" values={mttr} pointLabels={labels} unit=" min" floor={0} tone="warning" empty="Fewer than two days with a recovery, so there is no trend." /> : <p className="viz-empty">The incident log could not be loaded.</p>}
        </TrendTile>
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-2">
        <section className="glass p-5" aria-labelledby="ov-sev-title">
          <h2 id="ov-sev-title" className="mb-3 text-base font-semibold text-foreground">Events by severity</h2>
          {events === null ? <p className="viz-empty">Events could not be loaded.</p> : <SeverityTrend events={events} testId="overview-severity-trend" />}
        </section>
        {grid && grid.rows.length * grid.cols.length > 1 ? (
          <section className="glass p-5" aria-labelledby="ov-heat-title">
            <h2 id="ov-heat-title" className="mb-3 text-base font-semibold text-foreground">Where workloads run</h2>
            <HeatTable
              testId="overview-place-heatmap"
              label="Workloads by cluster and namespace, running out of total"
              rowHeader="Cluster"
              rows={grid.rows}
              cols={grid.cols}
              cell={(r, c) => {
                const x = grid.cells.get(`${r}\u0000${c}`);
                if (!x) return { state: 'none', text: '0', detail: `${r}, ${c}: no workloads` };
                const state = x.failing > 0 ? 'bad' : x.running < x.total ? 'warn' : 'ok';
                return { state, text: `${x.running}/${x.total}`, detail: `${r}, ${c}: ${x.running} of ${x.total} running` };
              }}
            />
          </section>
        ) : null}
      </div>
    </section>
  );
}
