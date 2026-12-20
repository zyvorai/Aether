// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { ArrowRight, DollarSign, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { apiFetch, apiPost } from '../utils/api';
import { formatUSD } from '../utils/formatters';
import { viewToPath } from '../utils/dashboardRoutes';
import Badge from './Badge';
import { BarList } from './ui/Viz';
import type { CostApplyReport, CostOptimizeReport } from '../types/api';
import GlassSection from './GlassSection';

function riskVariant(risk: string): 'green' | 'yellow' | 'red' | 'muted' {
  const l = risk.toLowerCase();
  if (l === 'low') return 'green';
  if (l === 'medium') return 'yellow';
  return 'red';
}

export default function CostIntelligencePanel() {
  const [report, setReport] = useState<CostOptimizeReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await apiFetch<CostOptimizeReport>('/intelligence/cost-optimize');
    setReport(data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const totalSavings =
    report?.recommendations.reduce((sum, r) => sum + r.savings_monthly_usd, 0) ?? 0;

  const savingsRows = [...(report?.recommendations ?? [])]
    .sort((a, b) => b.savings_monthly_usd - a.savings_monthly_usd)
    .slice(0, 5)
    .map((r) => ({ key: r.workload, count: r.savings_monthly_usd }));
  const savingsTakeaway =
    savingsRows.length === 0 || totalSavings <= 0
      ? ''
      : `${savingsRows[0].key} accounts for ${formatUSD(savingsRows[0].count)} of ${formatUSD(totalSavings)} (${Math.round((savingsRows[0].count / totalSavings) * 100)}%) in potential monthly savings.`;

  async function applyPatches(dryRun: boolean) {
    setApplying(true);
    const res = await apiPost<CostApplyReport>('/intelligence/cost-optimize/apply', { dry_run: dryRun });
    setApplying(false);
    if (res.success) {
      window.dispatchEvent(
        new CustomEvent('aether-toast', {
          detail: {
            message: dryRun
              ? `Cost dry-run: ${res.data?.applied.length ?? 0} patches`
              : `Cost applied ${res.data?.applied.length ?? 0} right-size patches`,
            type: 'success',
          },
        }),
      );
    }
  }

  async function enforceBudget(dryRun: boolean) {
    setApplying(true);
    const res = await apiPost<{ actions: Array<{ action: string }> }>('/intelligence/intent/budget/enforce', {
      dry_run: dryRun,
    });
    setApplying(false);
    if (res.success) {
      window.dispatchEvent(
        new CustomEvent('aether-toast', {
          detail: {
            message: `Budget enforce: ${res.data?.actions.length ?? 0} actions`,
            type: 'info',
          },
        }),
      );
    }
  }

  return (
        <GlassSection
      accent="blue"
      testId="cost-intelligence-panel"
      title="Cost Intelligence"
      subtitle="FinOps recommendations from utilization profiles and runtime placement."
      icon={<Sparkles className="h-5 w-5 text-success" />}
      actions={<div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => void enforceBudget(true)}
            disabled={applying}
            className="btn-tint btn-tint-warning"
            data-testid="intent-budget-enforce"
          >
            Enforce budget
          </button>
          <button
            type="button"
            onClick={() => void applyPatches(true)}
            disabled={applying || !(report?.recommendations.length ?? 0)}
            className="btn-tint btn-tint-success"
            data-testid="cost-apply-dry-run"
          >
            Dry-run right-size
          </button>
          <Link to={viewToPath('intelligence') + '?tab=cost'} className="text-xs text-primary hover:underline">
            Full report →
          </Link>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border glass-divider px-3 py-2 text-xs text-muted hover:border-primary/40"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
        </div>}
    ><div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="tahoe-stat-tile rounded-[var(--radius-md)] border border-border bg-surface p-4">
          <DollarSign className="mb-2 h-4 w-4 text-success" />
          <div className="text-2xl font-semibold text-success">{formatUSD(totalSavings)}</div>
          <div className="text-xs text-subtle">Potential savings / mo</div>
        </div>
        <div className="tahoe-stat-tile rounded-[var(--radius-md)] border border-border bg-surface p-4">
          <div className="text-2xl font-semibold text-foreground">
            {(report?.total_potential_savings_pct ?? 0).toFixed(1)}%
          </div>
          <div className="text-xs text-subtle">Fleet savings potential</div>
        </div>
        <div className="tahoe-stat-tile rounded-[var(--radius-md)] border border-border bg-surface p-4">
          <div className="text-2xl font-semibold text-foreground">{report?.recommendations.length ?? 0}</div>
          <div className="text-xs text-subtle">Optimization opportunities</div>
        </div>
      </div>

      {!report?.recommendations.length ? (
        <p className="text-sm text-subtle">No cost optimizations identified from the data available.</p>
      ) : (
        <>
        <div className="mb-4" data-testid="cost-savings-chart">
          <p className="viz-takeaway">{savingsTakeaway}</p>
          <BarList label="Potential monthly savings by workload, in US dollars" rows={savingsRows} tone="var(--tone-emerald)" format={formatUSD} />
        </div>
        <ul className="space-y-3">
          {report.recommendations.slice(0, 5).map((rec) => (
            <li
              key={rec.workload}
              className="flex flex-wrap items-start justify-between gap-3 glass px-4 py-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`${viewToPath('workloads')}?workload=${encodeURIComponent(rec.workload)}`}
                    className="font-medium text-primary hover:underline"
                  >
                    {rec.workload}
                  </Link>
                  <Badge text={`${rec.risk} risk`} variant={riskVariant(rec.risk)} />
                </div>
                <p className="mt-1 text-sm text-muted">{rec.reason}</p>
                <p className="mt-1 text-xs text-subtle">
                  {rec.current_runtime} → {rec.suggested_runtime} · save {rec.savings_pct.toFixed(0)}%
                </p>
              </div>
              <div className="text-right">
                <div className="text-lg font-semibold text-success">{formatUSD(rec.savings_monthly_usd)}</div>
                <Link
                  to={`${viewToPath('migrations')}?workload=${encodeURIComponent(rec.workload)}`}
                  className="mt-1 inline-flex items-center gap-1 text-xs text-primary hover:underline"
                >
                  Plan migration <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </li>
          ))}
        </ul>
        </>
      )}
    </GlassSection>
  );
}
