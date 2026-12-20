// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { withAuroraPage } from '../layout/AuroraPage';
import { useState, useEffect, useCallback, useMemo } from 'react';
import { Link } from 'react-router';
import { Download, Inbox, ShieldCheck } from 'lucide-react';
import { apiFetch, apiFetchSettled } from '../../utils/api';
import { viewToPath } from '../../utils/dashboardRoutes';
import { pathWithQuery } from '../../utils/urlState';
import { useQueryParam } from '../../utils/urlState';
import { useBufferedValue } from '../../hooks/useBufferedValue';
import { formatTimestamp } from '../../utils/formatters';
import PageToolbar from '../PageToolbar';
import Badge from '../Badge';
import EmptyState from '../EmptyState';
import PageLoading from '../PageLoading';
import PageLoadError from '../PageLoadError';
import { WorkloadContextBanner, WorkloadScopedCrossLinks } from '../QueryContextBanner';
import type { AuditResponse, AuditVerifyResponse } from '../../types/api';
import { StatStrip, BarList } from '../ui/Viz';

function AuditPage({ refreshKey }: { refreshKey?: number } = {}) {
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [verify, setVerify] = useState<AuditVerifyResponse | null>(null);
  const [verifying, setVerifying] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadError, setLoadError] = useState<string | undefined>(undefined);
  const [search, setSearch] = useQueryParam('q');
  const [workloadFilter, setWorkloadFilter] = useQueryParam('workload');
  const [bufferedWorkloadFilter, setBufferedWorkloadFilter] = useBufferedValue(workloadFilter, setWorkloadFilter);
  const [resultFilter, setResultFilter] = useQueryParam('result');

  const load = useCallback(async () => {
    setLoading(true);
    setLoadFailed(false);
    const [data, verifyData] = await Promise.all([
      apiFetchSettled<AuditResponse>('/audit'),
      apiFetchSettled<AuditVerifyResponse>('/audit/verify'),
    ]);
    // An empty trail must mean "nothing recorded", never "the request failed".
    if (!data.ok) {
      setLoadFailed(true);
      setLoadError(data.detail);
      setAudit(null);
      setVerify(null);
    } else {
      setAudit(data.data);
      setVerify(verifyData.ok ? verifyData.data : null);
    }
    setLoading(false);
  }, [refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  async function reVerify() {
    setVerifying(true);
    const result = await apiFetchSettled<AuditVerifyResponse>('/audit/verify');
    if (result.ok) setVerify(result.data);
    setVerifying(false);
  }

  const filteredEvents = useMemo(() => {
    if (!audit) return [];
    const q = search.trim().toLowerCase();
    const wl = workloadFilter.trim().toLowerCase();
    return audit.recent_events.filter((ev) => {
      if (wl && !ev.workload.toLowerCase().includes(wl)) return false;
      if (resultFilter === 'success' && ev.result.toLowerCase() !== 'success') return false;
      if (resultFilter === 'failure' && ev.result.toLowerCase() === 'success') return false;
      if (!q) return true;
      return (
        ev.action.toLowerCase().includes(q) ||
        ev.workload.toLowerCase().includes(q) ||
        ev.message.toLowerCase().includes(q)
      );
    });
  }, [audit, search, workloadFilter, resultFilter]);

  function downloadExport(format: 'json' | 'csv') {
    const rows = filteredEvents;
    if (rows.length === 0) return;
    let body: string;
    let mime: string;
    let filename: string;
    if (format === 'json') {
      body = JSON.stringify(rows, null, 2);
      mime = 'application/json';
      filename = 'aether-audit-export.json';
    } else {
      const header = 'id,timestamp,action,workload,result,runtime,message';
      const lines = rows.map(
        (ev) =>
          `"${ev.id}","${ev.timestamp}","${ev.action.replace(/"/g, '""')}","${ev.workload.replace(/"/g, '""')}","${ev.result}","${(ev.runtime ?? '').replace(/"/g, '""')}","${ev.message.replace(/"/g, '""')}"`,
      );
      body = [header, ...lines].join('\n');
      mime = 'text/csv';
      filename = 'aether-audit-export.csv';
    }
    const blob = new Blob([body], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (loading && !audit && !loadFailed) {
    return <PageLoading rows={5} />;
  }

  if (loadFailed) {
    return <PageLoadError title="Audit trail unavailable" detail={loadError} onRetry={() => void load()} />;
  }

  if (!audit) {
    return (
      <EmptyState icon={<Inbox size={48} />} title="No audit data" description="No audit events have been recorded" />
    );
  }

  const topActions = audit
    ? Object.entries(audit.summary.events_by_action ?? {}).map(([key, count]) => ({ key, count })).sort((a, b) => b.count - a.count).slice(0, 4)
    : [];

  const { total_events: auditTotal, failures: auditFailures } = audit.summary;
  const leader = topActions[0];
  const auditTakeaway =
    auditTotal === 0 || !leader
      ? ''
      : `${leader.key} is ${Math.round((leader.count / auditTotal) * 100)}% of ${auditTotal} entries; ${auditFailures === 0 ? 'none failed' : `${auditFailures} failed (${Math.round((auditFailures / auditTotal) * 100)}%)`}.`;

  const unreadable = Math.max(audit.unreadable_entries ?? 0, verify?.unreadable_entries ?? 0);

  return (
    <div>
      {unreadable > 0 ? (
        <div role="status" className="glass mb-4 text-sm text-warning" data-testid="audit-unreadable-notice">
          {unreadable} {unreadable === 1 ? 'entry' : 'entries'} written by a newer or different build could not be read.
          {' '}They are kept in the audit file untouched but are not shown or verified here.
        </div>
      ) : null}
      <StatStrip
        label="Audit summary"
        testId="audit-strip"
        stats={[
          {
            label: 'Success rate',
            value: audit.summary.total_events > 0 ? `${Math.round((audit.summary.successes / audit.summary.total_events) * 100)}%` : '—',
            tone: audit.summary.total_events === 0 ? undefined : audit.summary.failures > 0 ? 'warning' : 'success',
          },
          { label: 'Action types', value: Object.keys(audit.summary.events_by_action ?? {}).length },
        ]}
      >
        {topActions.length > 0 ? (
          <>
            <p className="viz-takeaway" data-testid="audit-takeaway">{auditTakeaway}</p>
            <BarList label="Audit entries by action" rows={topActions} />
          </>
        ) : null}
      </StatStrip>
      <WorkloadContextBanner
        testId="audit-workload-context"
        workload={workloadFilter}
        description="Audit entries for workload"
      >
        <WorkloadScopedCrossLinks workload={workloadFilter} prefix="audit" showGitops showDrift />
        {workloadFilter.trim() ? (
          <>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('openapi'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-openapi-link"
            >
              OpenAPI →
            </Link>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('rbac'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-rbac-link"
            >
              RBAC →
            </Link>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('secrets'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-secrets-link"
            >
              Secrets →
            </Link>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('policy'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-context-policy-link"
            >
              Policy →
            </Link>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('editor'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-context-editor-link"
            >
              Editor →
            </Link>
            {' · '}
            <Link
              to={pathWithQuery(viewToPath('gitops'), { workload: workloadFilter.trim() })}
              className="text-primary hover:underline"
              data-testid="audit-context-gitops-link"
            >
              GitOps →
            </Link>
          </>
        ) : null}
      </WorkloadContextBanner>
      <PageToolbar
        search={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search action, workload, message…"
        onRefresh={() => void load()}
        refreshing={loading}
        actions={
          filteredEvents.length > 0 ? (
            <div className="flex gap-2">
              <button
                type="button"
                data-testid="audit-export-json"
                onClick={() => downloadExport('json')}
                className="inline-flex items-center gap-1.5 rounded-xl border glass-divider px-3 py-2 text-xs text-muted hover:border-primary/40"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
              <button
                type="button"
                data-testid="audit-export-csv"
                onClick={() => downloadExport('csv')}
                className="inline-flex items-center gap-1.5 rounded-xl border glass-divider px-3 py-2 text-xs text-muted hover:border-primary/40"
              >
                <Download className="w-3.5 h-3.5" />
                CSV
              </button>
            </div>
          ) : undefined
        }
        filters={
          <>
          <input
            type="text"
            value={bufferedWorkloadFilter}
            onChange={(e) => setBufferedWorkloadFilter(e.target.value)}
            placeholder="Filter by workload…"
            className="glass-select min-w-[10rem]"
          />
          {resultFilter && (
            <button
              type="button"
              data-testid="audit-clear-filters"
              onClick={() => setResultFilter('')}
              className="rounded-xl border glass-divider px-3 py-2 text-xs text-muted hover:text-primary"
            >
              Clear result filter
            </button>
          )}
          </>
        }
      />

      <div className="mb-4 text-xs">
        <Link
          to={
            workloadFilter.trim()
              ? pathWithQuery(viewToPath('events'), { workload: workloadFilter.trim() })
              : viewToPath('events')
          }
          className="text-primary hover:underline"
          data-testid="audit-events-link"
        >
          View events feed →
        </Link>
        {workloadFilter.trim() ? (
          <WorkloadScopedCrossLinks workload={workloadFilter} prefix="audit" />
        ) : null}
        {' · '}
        <Link to={viewToPath('rbac')} className="text-primary hover:underline" data-testid="audit-footer-rbac-link">
          API access control →
        </Link>
      </div>

      <section className="stat-ribbon mb-6">
        <button type="button" onClick={() => { setResultFilter(''); setWorkloadFilter(''); setSearch(''); }} className="stat-item stat-item-button text-[13px] text-muted">
          <div className="stat-number text-foreground">{audit.summary.total_events}</div>Total events
        </button>
        <button type="button" onClick={() => setResultFilter('success')} className="stat-item stat-item-button text-[13px] text-muted">
          <div className="stat-number text-foreground">{audit.summary.successes}</div>Successes
        </button>
        <button type="button" onClick={() => setResultFilter('failure')} className="stat-item stat-item-button text-[13px] text-muted">
          <div className="stat-number text-foreground">{audit.summary.failures}</div>Failures
        </button>
        <button type="button" onClick={() => { setResultFilter(''); setWorkloadFilter(''); }} className="stat-item stat-item-button text-[13px] text-muted">
          <div className="stat-number text-foreground">{audit.summary.unique_workloads}</div>Workloads
        </button>
        {verify ? (
          <div className="stat-item"><div className="stat-number text-foreground">{verify.verified}</div>Verified</div>
        ) : null}
        {verify ? (
          <div className="stat-item"><div className="stat-number text-foreground">{verify.tampered}</div>Tampered</div>
        ) : null}
      </section>

      {verify && (
        <div className="glass mb-6" data-testid="audit-verify-panel">
          <div className="text-xs uppercase tracking-wider text-subtle mb-2">Integrity verification</div>
          <div className="flex items-center gap-3 flex-wrap">
            {verify.total === 0 && unreadable === 0 ? (
              <>
                <Badge text="NOTHING TO VERIFY" variant="muted" />
                <span className="text-sm text-muted">No audit entries yet, so there is no chain to check.</span>
              </>
            ) : (
              <>
                <Badge
                  text={verify.integrity === 'VERIFIED' && unreadable > 0 ? 'INCOMPLETE' : verify.integrity}
                  variant={
                    verify.integrity === 'TAMPERED' ? 'red' : verify.integrity === 'VERIFIED' && unreadable === 0 ? 'green' : 'yellow'
                  }
                />
                <span className="text-sm text-muted">
                  {verify.verified} of {verify.total} readable events verified successfully
                  {unreadable > 0 ? `; ${unreadable} unreadable ${unreadable === 1 ? 'entry was' : 'entries were'} not checked` : ''}
                </span>
              </>
            )}
            <button
              type="button"
              data-testid="audit-reverify"
              onClick={() => void reVerify()}
              disabled={verifying}
              className="ml-auto rounded-lg border glass-divider px-3 py-1 text-xs text-muted hover:border-primary/40 disabled:opacity-50"
            >
              {verifying ? 'Verifying…' : 'Re-verify integrity'}
            </button>
          </div>
          {verify.tampered_events.length > 0 && (
            <div className="mt-4 space-y-2">
              {verify.tampered_events.map((event) => (
                <div key={event.id} className="rounded-xl bg-danger/5 border border-danger/15 px-4 py-3 text-sm">
                  <div className="font-medium text-danger">
                    {event.action} on {event.workload}
                  </div>
                  <div className="mt-1 text-xs text-subtle">{formatTimestamp(event.timestamp)}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {audit.recent_events.length === 0 ? (
        <EmptyState icon={<Inbox size={48} />} title="No recent events" />
      ) : filteredEvents.length === 0 ? (
        <EmptyState icon={<Inbox size={48} />} title="No matching events" description="Try adjusting your search" />
      ) : (
        <div className="glass">
          <h2 className="text-lg font-semibold text-foreground mb-4">Recent events</h2>
          <div className="space-y-3 max-h-[600px] overflow-auto">
            {filteredEvents.map((ev) => (
              <div key={ev.id} className="glass flex items-start gap-3 p-4">
                <Badge text={ev.result} variant={ev.result.toLowerCase() === 'success' ? 'green' : 'red'} />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium text-foreground">{ev.action}</span>
                    <span className="text-xs text-subtle">on</span>
                    <Link
                      to={pathWithQuery(viewToPath('workloads'), { workload: ev.workload })}
                      className="text-sm text-primary hover:underline"
                    >
                      {ev.workload}
                    </Link>
                  </div>
                  <div className="text-xs text-muted mt-1">{ev.message}</div>
                  <div className="flex items-center gap-3 mt-2 text-xs text-subtle flex-wrap">
                    <span>{formatTimestamp(ev.timestamp)}</span>
                    {ev.runtime && <span>Runtime: {ev.runtime}</span>}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default withAuroraPage('audit', AuditPage);
