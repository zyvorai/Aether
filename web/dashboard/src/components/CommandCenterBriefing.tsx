// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  DollarSign,
  Gauge,
  Rocket,
  Sparkles,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../utils/api';
import { refreshMacOSOfflineCache, syncMacOSDockBadge, syncMacOSTray } from '../utils/macosBridge';
import { formatUSD } from '../utils/formatters';
import { fleetBreakdown, fleetPercent, fleetSubtitle, type FleetCounts } from '../utils/fleetHealth';
import type { AppView } from '../types/api';
import CommandMetricCard from './CommandMetricCard';

export interface CommandCenterBriefingData {
  generated_at: string;
  greeting: string;
  /** Null when no workload has a current health check. */
  fleet_health_pct: number | null;
  fleet?: FleetCounts;
  issues: Array<{
    severity: string;
    title: string;
    detail: string;
    workload?: string | null;
  }>;
  potential_savings_usd: number;
  migration_opportunities: number;
  capacity_risks: Array<{
    resource: string;
    days_remaining: number;
    summary: string;
  }>;
}

interface CommandCenterBriefingProps {
  onNavigate: (view: AppView) => void;
  refreshKey?: number;
  /** Workloads the page already lists. The briefing is computed on the server and can know of fewer. */
  listedWorkloads?: number;
  clusterContext?: {
    connected: boolean;
    clusterCount: number;
    mode?: string;
  };
}

function severityTone(severity: string): string {
  const s = severity.toLowerCase();
  if (s === 'critical' || s === 'high') return 'border-danger/30 bg-danger/10 text-danger';
  if (s === 'medium') return 'border-warning/30 bg-warning/10 text-warning';
  return 'glass text-muted';
}

export default function CommandCenterBriefing({ onNavigate, refreshKey = 0, clusterContext, listedWorkloads = 0 }: CommandCenterBriefingProps) {
  const [briefing, setBriefing] = useState<CommandCenterBriefingData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<CommandCenterBriefingData>('/command-center/briefing').then(async (data) => {
      if (!cancelled) {
        setBriefing(data);
        setLoading(false);
        if (data) {
          const issues = data.issues.filter((i) => i.severity !== 'info').length;
          window.dispatchEvent(
            new CustomEvent('aether-tray-health', {
              detail: { fleet_health_pct: data.fleet_health_pct, issues },
            }),
          );
          const sparkline = await apiFetch<{ sparkline: string }>('/intelligence/macos/tray-sparkline').catch(
            () => null,
          );
          // The tray shows a percentage, so there is nothing to send without one.
          if (data.fleet_health_pct !== null) {
            void syncMacOSTray(data.fleet_health_pct, issues, sparkline?.sparkline);
          }
          void syncMacOSDockBadge(issues);
          void refreshMacOSOfflineCache();
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  if (loading && !briefing) {
    return (
      <div className="glass mb-8 animate-pulse p-6 sm:p-8">
        <div className="h-8 w-48 rounded-lg glass-inset-surface" />
        <div className="mt-2 h-4 w-72 rounded-lg glass-inset-surface" />
        <div className="mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-32 rounded-2xl glass-inset-surface" />
          ))}
        </div>
      </div>
    );
  }

  if (!briefing) return null;

  const issueCount = briefing.issues.filter((i) => i.severity !== 'info').length;
  const topCapacity = briefing.capacity_risks[0];
  const fleetEmpty = briefing.fleet_health_pct === null;
  // The list above has workloads but the server's briefing has none with a health check: say that, not "connect workloads".
  const unchecked = listedWorkloads > 0 && (!briefing.fleet || briefing.fleet.total === 0);
  const issuesEmpty = issueCount === 0;
  const savingsEmpty = briefing.potential_savings_usd === 0;
  const migrationsEmpty = briefing.migration_opportunities === 0;

  return (
    <section className="glass p-5" data-testid="command-center-briefing">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="mb-3 flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" aria-hidden />
            <p className="text-[11px] font-semibold uppercase tracking-[0.04em] text-primary">Command Center</p>
          </div>
          <h2 className="text-lg font-semibold tracking-tight text-foreground">{briefing.greeting}</h2>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="max-w-2xl text-sm leading-relaxed text-muted">
              {unchecked && issueCount === 0
                ? `${listedWorkloads} workload${listedWorkloads === 1 ? ' is' : 's are'} listed, but none has a health check yet, so this briefing has nothing to score`
                : fleetSubtitle(issueCount, briefing.fleet_health_pct, briefing.fleet)}
            </p>
            {clusterContext ? (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">
                {clusterContext.clusterCount > 0
                  ? `${clusterContext.clusterCount} cluster${clusterContext.clusterCount === 1 ? '' : 's'} · ${clusterContext.connected ? 'Live' : 'Offline'}`
                  : clusterContext.mode ?? 'Local mode · No kubeconfig'}
              </span>
            ) : null}
          </div>
        </div>
        <div className="live-intelligence-badge">
          <span className="live-intelligence-dot" />
          <span className="text-xs font-medium text-foreground">Live Intelligence</span>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <CommandMetricCard
          label="Fleet Health"
          value={fleetPercent(briefing.fleet_health_pct)}
          icon={<Gauge className="h-3.5 w-3.5" />}
          accent={fleetEmpty ? 'muted' : 'emerald'}
          hint={unchecked ? 'Add a health check to a workload to score it' : fleetBreakdown(briefing.fleet)}
          isEmpty={fleetEmpty}
          onClick={() => onNavigate('health')}
          testId="briefing-fleet-health"
        >
          {!fleetEmpty ? (
            <div className="relative mt-4 h-1.5 glass-progress-track">
              <div
                className="h-full rounded-full bg-accent-fill transition-all"
                style={{ width: `${Math.min(100, Math.max(4, briefing.fleet_health_pct ?? 0))}%` }}
              />
            </div>
          ) : (
            <div className="relative mt-4 h-1.5 glass-progress-track">
              <div className="h-full w-1/4 rounded-full glass-inset-surface/80" />
            </div>
          )}
        </CommandMetricCard>

        <CommandMetricCard
          label="Issues Found"
          value={issueCount}
          icon={<AlertTriangle className="h-3.5 w-3.5" />}
          accent={issuesEmpty ? 'muted' : issueCount > 0 ? 'amber' : 'blue'}
          hint={issuesEmpty ? 'No active signals — fleet is calm' : 'View observability →'}
          isEmpty={issuesEmpty}
          onClick={() => onNavigate('observability')}
          testId="briefing-issues"
        />

        <CommandMetricCard
          label="Potential Savings"
          value={
            <>
              {formatUSD(briefing.potential_savings_usd)}
              <span className="ml-1 text-sm font-normal text-subtle">/mo</span>
            </>
          }
          icon={<DollarSign className="h-3.5 w-3.5" />}
          accent={savingsEmpty ? 'muted' : 'emerald'}
          hint={savingsEmpty ? (unchecked ? 'Not evaluated for the listed workloads yet' : 'Cost optimization activates with workloads') : 'Open cost intelligence →'}
          isEmpty={savingsEmpty}
          onClick={() => onNavigate('cost')}
          testId="briefing-savings"
        />

        <CommandMetricCard
          label="Migration Opportunities"
          value={briefing.migration_opportunities}
          icon={<Rocket className="h-3.5 w-3.5" />}
          accent={migrationsEmpty ? 'muted' : 'purple'}
          hint={migrationsEmpty ? 'No placement changes recommended yet' : 'Review migration planner →'}
          isEmpty={migrationsEmpty}
          onClick={() => onNavigate('migrations')}
          testId="briefing-migrations"
        />
      </div>

      {topCapacity ? (
        <div
          className="mt-5 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/25 bg-warning/10 px-4 py-3 backdrop-blur-xs"
          data-testid="briefing-capacity-risk"
        >
          <TrendingUp className="h-4 w-4 shrink-0 text-warning" />
          <div className="min-w-0 flex-1 text-sm text-warning">
            <span className="font-medium">Predicted capacity risk — </span>
            {topCapacity.summary}
            <span className="text-warning"> · {topCapacity.days_remaining} days</span>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('fabric')}
            className="inline-flex items-center gap-1 text-xs font-medium text-warning hover:text-foreground"
          >
            Open Fabric
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : null}

      {briefing.issues.length > 0 ? (
        <div className="mt-5 space-y-3">
          <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-subtle">Active signals</h3>
          <div className="grid gap-2 lg:grid-cols-2">
            {briefing.issues.slice(0, 4).map((issue, i) => (
              <div
                key={`${issue.title}-${i}`}
                className={`rounded-xl border px-4 py-3 backdrop-blur-xs ${severityTone(issue.severity)}`}
              >
                <div className="text-sm font-medium">{issue.title}</div>
                <div className="mt-1 text-xs opacity-80">{issue.detail}</div>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </section>
  );
}
