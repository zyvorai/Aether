// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useEffect, useMemo, useRef, useState } from 'react';
import { History, X } from 'lucide-react';
import type { Event } from '../../types/api';
import type { ChangeFeed } from '../../types/operator';
import { apiFetchSettled } from '../../utils/api';
import { formatAge } from '../../utils/age';
import { readLastVisit, summariseSince, writeLastVisit } from '../../utils/sinceVisit';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * A strip under the hero: what changed since this browser last opened the Overview.
 * Only changes and events that carry a time are counted. The first visit shows nothing,
 * and the visit time is stored only in this browser.
 */
export default function SinceLastVisit({ events, onChanges, onEvents }: { events: Event[] | null; onChanges: () => void; onEvents: () => void }) {
  const lastRef = useRef<number | null>(readLastVisit());
  const [feed, setFeed] = useState<ChangeFeed | null | 'failed'>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let live = true;
    if (lastRef.current !== null) {
      void apiFetchSettled<ChangeFeed>('/changes?since=30d&limit=1000').then((r) => {
        if (live) setFeed(r.ok ? r.data : 'failed');
      });
    }
    // The visit counts once the reader has stayed a few seconds, so a reload does not erase the strip.
    const stamp = window.setTimeout(() => writeLastVisit(), 8000);
    return () => {
      live = false;
      window.clearTimeout(stamp);
    };
  }, []);

  const since = lastRef.current;
  const summary = useMemo(() => {
    if (since === null || feed === null || feed === 'failed' || events === null) return null;
    return summariseSince(since, feed.changes, events);
  }, [since, feed, events]);

  if (since === null || dismissed || !summary) return null;
  const parts = [
    summary.deploys ? plural(summary.deploys, 'deploy') : null,
    summary.incidents ? plural(summary.incidents, 'incident') : null,
    summary.otherChanges ? plural(summary.otherChanges, 'other change') : null,
    summary.events ? `${plural(summary.events, 'event')}${summary.criticalEvents ? ` (${summary.criticalEvents} critical)` : ''}` : null,
  ].filter(Boolean);

  return (
    <section className="since-visit glass" aria-label="Since you last looked" data-testid="overview-since-visit">
      <History className="h-4 w-4 shrink-0 text-primary" aria-hidden />
      <p>
        <strong>Since you last looked ({formatAge(new Date(since).toISOString())} ago):</strong>{' '}
        {summary.quiet ? 'nothing new was recorded.' : `${parts.join(', ')}.`}
      </p>
      {!summary.quiet ? (
        <span className="since-visit-links">
          {summary.deploys + summary.incidents + summary.otherChanges > 0 ? <button type="button" onClick={onChanges}>See changes</button> : null}
          {summary.events > 0 ? <button type="button" onClick={onEvents}>See events</button> : null}
        </span>
      ) : null}
      <button type="button" className="since-visit-close" aria-label="Hide this until next visit" onClick={() => setDismissed(true)}>
        <X className="h-4 w-4" aria-hidden />
      </button>
    </section>
  );
}
