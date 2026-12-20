// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { Cloud, FlaskConical } from 'lucide-react';
import { withAuroraPage } from '../layout/AuroraPage';
import { Card, CardBody, CardHeader } from '../ui/Card';
import { StatStrip } from '../ui/Viz';
import PageLoading from '../PageLoading';
import PageLoadError from '../PageLoadError';
import PageTabs from '../PageTabs';
import EmptyState from '../EmptyState';
import Illustration from '../viz/Illustrations';
import Integrations from '../viz/Integrations';
import { MetricBars, ProviderMark, RegionHeat, StackBar, type Segment } from '../cloud/CloudViz';
import { apiFetchSettled } from '../../utils/api';
import { useQueryParam } from '../../utils/urlState';
import {
  KIND_LABEL,
  NO_ZONE,
  PROVIDER_META,
  allNodes,
  archMix,
  byProvider,
  byRegion,
  instanceMix,
  pct,
  plural,
  placementInsights,
  providerName,
  regionMatrix,
  spotSplit,
  totalsOf,
  zoneSpread,
  type CloudInventory,
  type ClusterCloud,
  type ProviderId,
} from '../../utils/cloud';

type Tab = 'overview' | 'cluster' | 'placement';

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function Overview({ inv }: { inv: CloudInventory }) {
  const nodes = allNodes(inv);
  const t = totalsOf(nodes, inv.clusters.length);
  const providers = byProvider(inv);
  const regions = byRegion(inv);
  const split = spotSplit(nodes);
  const clusterSegs: Segment[] = providers.map((p) => ({ key: p.provider, label: providerName(p.provider), value: p.clusters, tone: PROVIDER_META[p.provider].tone, provider: p.provider }));
  const archSegs: Segment[] = archMix(nodes).map((a, i) => ({ key: a.key, label: a.key, value: a.count, tone: ['var(--tone-sky)', 'var(--tone-violet)', 'var(--tone-slate)'][i % 3] }));
  return (
    <div className="space-y-6" data-testid="cloud-overview">
      <StatStrip
        label="Cloud totals"
        testId="cloud-totals"
        stats={[
          { label: 'Clusters', value: t.clusters },
          { label: 'Nodes', value: t.nodes },
          { label: 'Allocatable vCPU', value: fmt(t.cpu) },
          { label: 'Allocatable memory (GiB)', value: fmt(t.memGib) },
          { label: 'GPUs', value: t.gpu },
        ]}
      />
      <div className="cloud-grid">
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Clusters per provider</h2>
            <p className="text-sm text-muted">A cluster counts for every provider that has a node in it.</p>
          </CardHeader>
          <CardBody>
            <StackBar title="Clusters per provider" unit="clusters" segments={clusterSegs} testId="cloud-clusters-per-provider" />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Spot and preemptible</h2>
            <p className="text-sm text-muted">Only nodes labelled spot or preemptible count. Any other node is shown as not marked spot, not as on-demand.</p>
          </CardHeader>
          <CardBody>
            <StackBar
              title="Nodes by purchase label"
              unit="nodes"
              testId="cloud-spot"
              segments={[
                { key: 'spot', label: 'Spot / preemptible', value: split.spot, tone: 'var(--tone-amber)' },
                { key: 'other', label: 'Not marked spot', value: split.notSpot, tone: 'var(--tone-slate)' },
              ]}
            />
          </CardBody>
        </Card>
        <Card>
          <CardHeader>
            <h2 className="text-base font-semibold">Architecture mix</h2>
            <p className="text-sm text-muted">From the kubernetes.io/arch label.</p>
          </CardHeader>
          <CardBody>
            <StackBar title="Nodes by architecture" unit="nodes" segments={archSegs} testId="cloud-arch" />
          </CardBody>
        </Card>
      </div>
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold">By provider</h2>
          <p className="text-sm text-muted">Bars show nodes. vCPU and memory are allocatable.</p>
        </CardHeader>
        <CardBody>
          <MetricBars
            label="Nodes, vCPU, memory and GPU per provider"
            testId="cloud-by-provider"
            rows={providers.map((p) => ({
              key: p.provider,
              label: providerName(p.provider),
              provider: p.provider,
              value: p.nodes,
              text: `${p.nodes} ${plural(p.nodes, 'node')} · ${fmt(p.cpu)} vCPU · ${fmt(p.memGib)} GiB · ${p.gpu} GPU · ${p.clusters} ${plural(p.clusters, 'cluster')}`,
            }))}
          />
        </CardBody>
      </Card>
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold">By region</h2>
          <p className="text-sm text-muted">From topology.kubernetes.io/region. Nodes without it are grouped as “(no region label)”.</p>
        </CardHeader>
        <CardBody className="space-y-5">
          <MetricBars
            label="Nodes, vCPU, memory and GPU per provider and region"
            testId="cloud-by-region"
            rows={regions.map((r) => ({
              key: `${r.provider}/${r.region}`,
              label: `${r.region}`,
              provider: r.provider,
              value: r.nodes,
              text: `${providerName(r.provider)} · ${r.nodes} ${plural(r.nodes, 'node')} · ${fmt(r.cpu)} vCPU · ${fmt(r.memGib)} GiB · ${r.gpu} GPU`,
            }))}
          />
          <RegionHeat matrix={regionMatrix(inv)} testId="cloud-region-heat" />
        </CardBody>
      </Card>
      <Integrations ids={['eks', 'gke', 'aks', 'kubernetes']} title="Managed Kubernetes it reads from" testId="cloud-integrations" />
    </div>
  );
}

function ClusterView({ inv, cluster, onPick }: { inv: CloudInventory; cluster: string; onPick: (c: string) => void }) {
  const readable = inv.clusters.filter((c) => c.reachable);
  const c: ClusterCloud | undefined = readable.find((x) => x.cluster === cluster) ?? readable[0];
  if (!c) return <EmptyState icon={<Cloud className="h-5 w-5" />} title="No readable cluster" description="None of the clusters answered. Check the kubeconfig contexts on the Clusters page." />;
  const zones = zoneSpread(c.nodes);
  const flagged = c.workloads.filter((w) => w.single_zone);
  const instances = instanceMix(c.nodes);
  const zoneNames = zones.filter((z) => z.zone !== NO_ZONE).map((z) => z.zone);
  return (
    <div className="space-y-6" data-testid="cloud-cluster">
      <div className="flex flex-wrap items-center gap-3">
        <label className="text-sm text-muted" htmlFor="cloud-cluster-select">Cluster</label>
        <select id="cloud-cluster-select" className="cloud-select" value={c.cluster} onChange={(e) => onPick(e.target.value)}>
          {readable.map((x) => (
            <option key={x.cluster} value={x.cluster}>{x.cluster}</option>
          ))}
        </select>
        <span className="text-sm text-muted">
          <ProviderMark provider={(c.provider in PROVIDER_META ? c.provider : 'onprem') as ProviderId} /> {providerName(c.provider)} · {c.nodes.length} nodes
        </span>
      </div>
      {c.notes.length > 0 ? (
        <p className="text-sm text-warning" role="status">Partly unreadable: {c.notes.join('; ')}</p>
      ) : null}
      {c.nodes.length === 0 ? (
        <EmptyState icon={<Cloud className="h-5 w-5" />} title="No nodes returned" description="This cluster answered, but listing nodes returned nothing." />
      ) : (
        <>
          <div className="cloud-grid">
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold">Zone spread of nodes</h2>
                <p className="text-sm text-muted">From topology.kubernetes.io/zone.</p>
              </CardHeader>
              <CardBody>
                {zoneNames.length === 0 ? <p className="viz-empty">No node carries a zone label, so spread cannot be shown.</p> : null}
                <MetricBars
                  label="Nodes and pods per zone"
                  testId="cloud-zone-nodes"
                  rows={zones.map((z) => ({ key: z.zone, label: z.zone, value: z.nodes, text: `${z.nodes} ${plural(z.nodes, 'node')} · ${fmt(z.cpu)} vCPU · ${z.pods} ${plural(z.pods, 'pod')}`, tone: 'var(--tone-teal)' }))}
                />
              </CardBody>
            </Card>
            <Card>
              <CardHeader>
                <h2 className="text-base font-semibold">Instance types</h2>
                <p className="text-sm text-muted">From node.kubernetes.io/instance-type.</p>
              </CardHeader>
              <CardBody>
                <MetricBars label="Nodes per instance type" testId="cloud-instances" rows={instances.map((i) => ({ key: i.key, label: i.key, value: i.count, text: `${i.count} ${plural(i.count, 'node')}`, tone: 'var(--tone-violet)' }))} />
              </CardBody>
            </Card>
          </div>
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold">Workload zone spread</h2>
              <p className="text-sm text-muted">
                Pods per zone for the largest workloads. {flagged.length > 0 ? `${flagged.length} run in a single zone while the cluster spans several.` : 'None is confined to a single zone.'}
              </p>
            </CardHeader>
            <CardBody>
              {c.workloads.length === 0 ? (
                <p className="viz-empty">No scheduled pods were returned.</p>
              ) : (
                <div className="cloud-table-wrap">
                  <table className="cloud-table" data-testid="cloud-workloads">
                    <caption className="sr-only">Pods per zone for each workload</caption>
                    <thead>
                      <tr>
                        <th scope="col">Workload</th>
                        <th scope="col">Pods</th>
                        {zoneNames.map((z) => (
                          <th key={z} scope="col">{z}</th>
                        ))}
                        <th scope="col">Spread</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.workloads.slice(0, 40).map((w) => (
                        <tr key={`${w.namespace}/${w.kind}/${w.name}`}>
                          <th scope="row">{w.namespace}/{w.name}</th>
                          <td>{w.pods}</td>
                          {zoneNames.map((z) => (
                            <td key={z}>{w.zones[z] ?? 0}</td>
                          ))}
                          <td data-flag={w.single_zone ? '' : undefined}>{w.single_zone ? '▲ single zone' : w.unzoned > 0 ? 'some pods on unlabelled nodes' : 'spread'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold">Node pools</h2>
              <p className="text-sm text-muted">Allocatable against the sum of pod requests. Requests are what pods ask for, not what they use.</p>
            </CardHeader>
            <CardBody>
              <div className="cloud-table-wrap">
                <table className="cloud-table" data-testid="cloud-pools">
                  <caption className="sr-only">Node pools</caption>
                  <thead>
                    <tr>
                      <th scope="col">Pool</th>
                      <th scope="col">Nodes</th>
                      <th scope="col">Spot</th>
                      <th scope="col">vCPU requested / allocatable</th>
                      <th scope="col">Memory GiB requested / allocatable</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.pools.map((p) => (
                      <tr key={p.pool}>
                        <th scope="row">{p.pool}</th>
                        <td>{p.nodes}</td>
                        <td>{p.spot_nodes}</td>
                        <td>{fmt(p.cpu_requested)} / {fmt(p.cpu_allocatable)} ({pct(p.cpu_requested, p.cpu_allocatable)}%)</td>
                        <td>{fmt(p.mem_requested_gib)} / {fmt(p.mem_allocatable_gib)} ({pct(p.mem_requested_gib, p.mem_allocatable_gib)}%)</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardBody>
          </Card>
          <Card>
            <CardHeader>
              <h2 className="text-base font-semibold">Storage by provisioner</h2>
              <p className="text-sm text-muted">From StorageClasses and PersistentVolumes (the CSI driver, else the class provisioner).</p>
            </CardHeader>
            <CardBody>
              {c.storage.length === 0 ? (
                <p className="viz-empty">No storage classes or volumes were readable.</p>
              ) : (
                <MetricBars
                  label="Volumes per provisioner"
                  testId="cloud-storage"
                  rows={c.storage.map((s) => ({ key: s.provisioner, label: s.provisioner, value: s.volumes, text: `${s.volumes} ${plural(s.volumes, 'volume')} · ${fmt(s.capacity_gib)} GiB · ${s.storage_classes} ${plural(s.storage_classes, 'class', 'classes')}`, tone: 'var(--tone-emerald)' }))}
                />
              )}
            </CardBody>
          </Card>
        </>
      )}
    </div>
  );
}

function Placement({ inv }: { inv: CloudInventory }) {
  const items = useMemo(() => placementInsights(inv), [inv]);
  return (
    <Card data-testid="cloud-placement">
      <CardHeader>
        <h2 className="text-base font-semibold">Placement</h2>
        <p className="text-sm text-muted">What the node and pod metadata shows. These are observations, not instructions.</p>
      </CardHeader>
      <CardBody>
        {items.length === 0 ? (
          <p className="viz-empty">Nothing to flag: no workload is confined to one zone, and every cluster with labels spans more than one region or has complete labels.</p>
        ) : (
          <ul className="cloud-insights">
            {items.map((i) => (
              <li key={i.id} data-kind={i.kind}>
                <span className="cloud-kind">{KIND_LABEL[i.kind]}</span>
                <Link className="viz-focus" to={i.href}>{i.cluster === i.title ? i.title : `${i.cluster} · ${i.title}`}</Link>
                <p>{i.detail}</p>
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}

function CloudPage({ refreshKey }: { refreshKey?: number }) {
  const [tabParam, setTab] = useQueryParam('tab', 'overview');
  const [cluster, setCluster] = useQueryParam('cluster');
  const [demoParam, setDemo] = useQueryParam('demo');
  const demo = demoParam === '1';
  const tab: Tab = tabParam === 'cluster' || tabParam === 'placement' ? tabParam : 'overview';
  const [inv, setInv] = useState<CloudInventory | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    const res = await apiFetchSettled<CloudInventory>(`/cluster/cloud${demo ? '?demo=1' : ''}`);
    if (res.ok) setInv(res.data);
    else setFailed(true);
  }, [demo]);
  useEffect(() => {
    setInv(null);
    void load();
  }, [load, refreshKey]);

  if (failed) return <PageLoadError title="Cloud inventory unavailable" onRetry={() => void load()} />;
  if (!inv) return <PageLoading rows={5} />;

  const readable = inv.clusters.filter((c) => c.reachable && c.nodes.length > 0);
  const insightCount = placementInsights(inv).length;
  return (
    <div className="cloud-root space-y-6" data-testid="cloud-page">
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted" data-testid="cloud-source">
        <span className="cloud-source">{inv.source === 'demo' ? 'Demo data' : 'From Kubernetes node metadata'}</span>
        <span>{inv.source === 'demo' ? 'A synthetic multi-provider fleet, not read from any cluster.' : 'No cloud-provider API or credentials, and no prices.'}</span>
        {demo ? (
          <button type="button" className="btn-secondary" onClick={() => setDemo('')}>Leave demo</button>
        ) : null}
      </p>
      {readable.length === 0 ? (
        <EmptyState
          art={<Illustration name="graph" />}
          icon={<Cloud className="h-5 w-5" />}
          title={inv.clusters.length === 0 ? 'No cluster to read' : 'No readable nodes'}
          description={
            inv.clusters.length === 0
              ? 'Add a kubeconfig context or run Aether in a cluster. Nothing here needs cloud credentials: it reads node labels and provider IDs from the Kubernetes API.'
              : 'The clusters did not return any node. Check their reachability on the Clusters page.'
          }
          action={
            <button type="button" className="btn-secondary" onClick={() => setDemo('1')}>
              <FlaskConical className="h-4 w-4" aria-hidden /> Preview with a demo fleet
            </button>
          }
        />
      ) : (
        <>
          <PageTabs<Tab>
            tabs={[
              { id: 'overview', label: 'Overview' },
              { id: 'cluster', label: 'Cluster' },
              { id: 'placement', label: `Placement${insightCount ? ` (${insightCount})` : ''}` },
            ]}
            active={tab}
            onChange={setTab}
          />
          {tab === 'overview' ? <Overview inv={inv} /> : null}
          {tab === 'cluster' ? <ClusterView inv={inv} cluster={cluster} onPick={setCluster} /> : null}
          {tab === 'placement' ? <Placement inv={inv} /> : null}
        </>
      )}
    </div>
  );
}

export default withAuroraPage('cloud', CloudPage);
