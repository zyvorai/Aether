// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Plug } from 'lucide-react';
import { withAuroraPage } from '../layout/AuroraPage';
import { Card, CardBody, CardHeader } from '../ui/Card';
import { Badge } from '../ui/Badge';
import PageLoading from '../PageLoading';
import PageLoadError from '../PageLoadError';
import EmptyState from '../EmptyState';
import { apiFetchSettled, apiPost } from '../../utils/api';
import { useAuth } from '../../contexts/AuthContext';
import { copyToClipboard } from '../../utils/clipboard';

interface McpTool {
  name: string;
  description: string;
  annotations?: { readOnlyHint?: boolean };
}
interface McpCall {
  at: string;
  tool: string;
  ok: boolean;
  millis: number;
}
interface McpProposal {
  id: string;
  tool: string;
  arguments: Record<string, unknown>;
  status: 'pending' | 'approved' | 'rejected' | 'failed' | 'expired';
  created_at: string;
  result?: string | null;
}
interface McpStatus {
  proposals: McpProposal[];
  protocol: string;
  path: string;
  tools: McpTool[];
  calls: McpCall[];
}

function CopyBlock({ label, text }: { label: string; text: string }) {
  const [done, setDone] = useState(false);
  return (
    <div className="relative">
      <pre className="overflow-x-auto rounded-xl border border-border bg-surface p-4 pr-12 text-[13px] leading-relaxed" aria-label={label}>
        <code>{text}</code>
      </pre>
      <button
        type="button"
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-full text-muted hover:bg-hover hover:text-foreground"
        aria-label={`Copy ${label}`}
        onClick={async () => {
          if (await copyToClipboard(text)) {
            setDone(true);
            window.setTimeout(() => setDone(false), 1500);
          }
        }}
      >
        {done ? <Check size={15} aria-hidden /> : <Copy size={15} aria-hidden />}
      </button>
    </div>
  );
}

function McpPage({ refreshKey }: { refreshKey?: number } = {}) {
  const [status, setStatus] = useState<McpStatus | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const { canMutate } = useAuth();

  const load = useCallback(async () => {
    const result = await apiFetchSettled<McpStatus>('/mcp/status');
    if (result.ok) {
      setStatus(result.data);
      setFailed(false);
    } else {
      setFailed(true);
    }
  }, [refreshKey]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (id: string, verdict: 'approve' | 'reject') => {
    setBusy(id);
    setProblem(null);
    const res = await apiPost(`/mcp/proposals/${id}/${verdict}`);
    if (!res.success) setProblem(res.error ?? `Could not ${verdict} the proposal`);
    setBusy(null);
    await load();
  };

  if (failed) return <PageLoadError title="MCP status unavailable" onRetry={() => void load()} />;
  if (!status) return <PageLoading rows={4} />;

  const url = `${window.location.origin}${status.path}`;
  const claudeCode = `claude mcp add --transport http aether ${url}`;
  const config = JSON.stringify({ mcpServers: { aether: { type: 'http', url } } }, null, 2);

  return (
    <div className="space-y-6" data-testid="mcp-page">
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Connect an agent</h2>
          <p className="text-sm text-muted">
            Aether speaks the Model Context Protocol ({status.protocol}) over HTTP. An agent in Claude Code, Claude Desktop or your editor can then
            ask about workloads, drift, cost and security. Read tools answer at once. A tool that would change something only creates a proposal, which waits for you below.
          </p>
        </CardHeader>
        <CardBody className="space-y-4">
          <div>
            <p className="mb-2 text-sm font-medium">Claude Code</p>
            <CopyBlock label="Claude Code command" text={claudeCode} />
          </div>
          <div>
            <p className="mb-2 text-sm font-medium">Any MCP client</p>
            <CopyBlock label="MCP client configuration" text={config} />
          </div>
          <p className="text-xs text-subtle">The endpoint uses the same sign-in as the rest of the API. Sign in or pass your API token as a bearer header.</p>
        </CardBody>
      </Card>

      <Card data-testid="mcp-proposals">
        <CardHeader>
          <h2 className="text-lg font-semibold">Waiting for approval</h2>
          <p className="text-sm text-muted">Nothing an agent proposes runs until someone with operator access approves it here.</p>
        </CardHeader>
        <CardBody>
          {problem ? <p className="mb-3 text-sm text-danger" role="alert">{problem}</p> : null}
          {status.proposals.length === 0 ? (
            <EmptyState icon={<Plug className="h-5 w-5" />} title="Nothing to approve" description="Proposals from connected agents appear here." />
          ) : (
            <ul className="space-y-3">
              {status.proposals.map((p) => (
                <li key={p.id} className="rounded-xl border border-border p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <code className="text-[13px] font-medium">{p.tool}</code>
                    <Badge variant={p.status === 'pending' ? 'warning' : p.status === 'approved' ? 'success' : p.status === 'rejected' || p.status === 'expired' ? 'default' : 'danger'}>
                      {p.status}
                    </Badge>
                  </div>
                  <pre className="mt-2 overflow-x-auto rounded-lg bg-surface p-2 text-xs">{JSON.stringify(p.arguments, null, 2)}</pre>
                  {p.result ? <p className="mt-2 break-words text-xs text-muted">{p.result}</p> : null}
                  {p.status === 'pending' ? (
                    <div className="mt-3 flex gap-2">
                      <button type="button" className="btn-primary" disabled={!canMutate || busy === p.id} onClick={() => void decide(p.id, 'approve')}>
                        Approve and run
                      </button>
                      <button type="button" className="btn-secondary" disabled={!canMutate || busy === p.id} onClick={() => void decide(p.id, 'reject')}>
                        Reject
                      </button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Tools offered</h2>
          <p className="text-sm text-muted">{status.tools.length} tools. Read tools run with viewer permissions; the rest only propose.</p>
        </CardHeader>
        <CardBody>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {status.tools.map((tool) => (
              <li key={tool.name} className="rounded-xl border border-border p-3">
                <div className="flex items-center justify-between gap-2">
                  <code className="text-[13px] font-medium">{tool.name}</code>
                  {tool.annotations?.readOnlyHint ? <Badge variant="success">read-only</Badge> : <Badge variant="warning">needs approval</Badge>}
                </div>
                <p className="mt-1 text-sm text-muted">{tool.description}</p>
              </li>
            ))}
          </ul>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold">Recent calls</h2>
        </CardHeader>
        <CardBody>
          {status.calls.length === 0 ? (
            <EmptyState icon={<Plug className="h-5 w-5" />} title="No calls yet" description="Calls from connected agents appear here, newest first." />
          ) : (
            <ul className="divide-y divide-border text-sm">
              {status.calls.map((call, i) => (
                <li key={`${call.at}-${i}`} className="flex items-center justify-between gap-3 py-2">
                  <code>{call.tool}</code>
                  <span className="flex items-center gap-3 text-muted">
                    <Badge variant={call.ok ? 'success' : 'danger'}>{call.ok ? 'ok' : 'error'}</Badge>
                    <span className="tabular-nums">{call.millis} ms</span>
                    <time dateTime={call.at}>{new Date(call.at).toLocaleTimeString()}</time>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}

export default withAuroraPage('mcp', McpPage);
