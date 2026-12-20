// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import type { WorkloadResponse } from '../../types/api';
import { fleetHealth, groupByRuntime } from '../../utils/fleetHeat';
import type { WorkloadCondition } from '../../utils/workloadStatus';

const CONDITION_LABEL: Record<WorkloadCondition, string> = {
  running: 'Running',
  degraded: 'Degraded',
  failing: 'Failing',
  stopped: 'Stopped',
  unknown: 'Unknown',
};

const VERDICT_COPY = {
  healthy: 'Everything is running',
  attention: 'Some workloads need attention',
  critical: 'Something is failing',
  empty: 'No workloads yet',
} as const;

const RING_RADIUS = 52;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

/**
 * The Overview's opening: one ring for how much of the fleet is running and one
 * tile per workload, grouped by runtime and coloured by state. Problems sort to
 * the front of each group. Colour is never the only cue: every tile carries its
 * state in its accessible name and the legend names each state.
 */
export default function FleetHero({
  workloads,
  onRuntime,
  onWorkload,
}: {
  /** null when the workload list could not be loaded. */
  workloads: WorkloadResponse[] | null;
  onRuntime: (runtime: string) => void;
  /** Open the workload list filtered to one workload name. */
  onWorkload?: (name: string) => void;
}) {
  if (workloads === null || workloads.length === 0) return null;
  const health = fleetHealth(workloads);
  const groups = groupByRuntime(workloads);
  const problems = groups
    .flatMap((g) => g.tiles)
    .filter((t) => t.condition === 'failing' || t.condition === 'degraded')
    .sort((a, b) => (a.condition === b.condition ? a.name.localeCompare(b.name) : a.condition === 'failing' ? -1 : 1));
  const shown = problems.slice(0, 3);
  const present = new Set(groups.flatMap((g) => g.tiles.map((t) => t.condition)));

  return (
    <section className="fleet-hero" aria-label="Fleet health" data-testid="overview-fleet-hero" data-verdict={health.verdict}>
      <div className="fleet-hero-ring">
        <svg viewBox="0 0 120 120" width="148" height="148" aria-hidden>
          <circle cx="60" cy="60" r={RING_RADIUS} className="fleet-hero-ring-track" />
          <circle
            cx="60"
            cy="60"
            r={RING_RADIUS}
            className="fleet-hero-ring-value"
            strokeDasharray={`${(RING_LENGTH * health.percent) / 100} ${RING_LENGTH}`}
            transform="rotate(-90 60 60)"
          />
        </svg>
        <div className="fleet-hero-ring-label">
          <strong>{health.percent}%</strong>
          <span>running</span>
        </div>
      </div>

      <div className="fleet-hero-body">
        <p className="fleet-hero-eyebrow">Fleet</p>
        <h2 className="fleet-hero-title">{VERDICT_COPY[health.verdict]}</h2>
        <p className="fleet-hero-sub">
          {health.running} of {health.total} workloads running across {groups.length} {groups.length === 1 ? 'runtime' : 'runtimes'}.
        </p>

        {problems.length > 0 ? (
          <p className="fleet-hero-problems" data-testid="fleet-hero-problems">
            <span>Start with</span>
            {shown.map((t) => (
              <button key={t.name} type="button" data-condition={t.condition} onClick={() => onWorkload?.(t.name)} disabled={!onWorkload} title={`${t.name}: ${t.status}`}>
                <i aria-hidden />
                {t.name}
                <small>{CONDITION_LABEL[t.condition].toLowerCase()}</small>
              </button>
            ))}
            {problems.length > shown.length ? <span>and {problems.length - shown.length} more</span> : null}
          </p>
        ) : null}

        <div className="fleet-heat">
          {groups.map((group) => (
            <div key={group.runtime} className="fleet-heat-group" data-tone={group.tone}>
              <button
                type="button"
                className="fleet-heat-label"
                onClick={() => group.runtime && onRuntime(group.runtime)}
                disabled={!group.runtime}
              >
                <i aria-hidden />
                {group.label}
                <span>{group.tiles.length}</span>
              </button>
              <ul className="fleet-heat-tiles">
                {group.tiles.map((tile) => (
                  <li
                    key={`${group.runtime}/${tile.name}`}
                    className="fleet-heat-tile"
                    data-condition={tile.condition}
                    title={`${tile.name}: ${tile.status}`}
                    aria-label={`${tile.name}, ${CONDITION_LABEL[tile.condition]}`}
                  />
                ))}
              </ul>
            </div>
          ))}
        </div>

        <ul className="fleet-heat-legend" aria-label="Legend">
          {(['running', 'degraded', 'failing', 'stopped', 'unknown'] as const)
            .filter((c) => present.has(c))
            .map((c) => (
              <li key={c} data-condition={c}>
                <i aria-hidden />
                {CONDITION_LABEL[c]}
              </li>
            ))}
        </ul>
      </div>
    </section>
  );
}
