// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

/** What happened since the reader last opened the Overview, counted only from records that carry a time. */

export const LAST_VISIT_KEY = 'aether_overview_last_visit';

export interface SinceSummary {
  since: number;
  deploys: number;
  incidents: number;
  otherChanges: number;
  criticalEvents: number;
  events: number;
  /** True when there is nothing to report. */
  quiet: boolean;
}

interface Timed {
  at: string;
  kind: string;
}

export function summariseSince(
  since: number,
  changes: readonly Timed[],
  events: readonly { timestamp: string; severity: string }[],
): SinceSummary {
  const after = (iso: string) => {
    const t = Date.parse(iso);
    return Number.isFinite(t) && t > since;
  };
  const recent = changes.filter((c) => after(c.at));
  const deploys = recent.filter((c) => c.kind === 'deploy').length;
  const incidents = recent.filter((c) => c.kind === 'incident').length;
  const newEvents = events.filter((e) => after(e.timestamp));
  const criticalEvents = newEvents.filter((e) => ['critical', 'error', 'fatal', 'high'].includes(e.severity.toLowerCase())).length;
  return {
    since,
    deploys,
    incidents,
    otherChanges: recent.length - deploys - incidents,
    criticalEvents,
    events: newEvents.length,
    quiet: recent.length === 0 && newEvents.length === 0,
  };
}

export function readLastVisit(): number | null {
  try {
    const n = Number(localStorage.getItem(LAST_VISIT_KEY));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

export function writeLastVisit(ms = Date.now()): void {
  try {
    localStorage.setItem(LAST_VISIT_KEY, String(ms));
  } catch {
    /* private mode: no strip next time, nothing breaks */
  }
}
