// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

/**
 * Technologies Aether really works with. Every entry names the place in the
 * repository that proves it; nothing is listed on the strength of a roadmap.
 * An entry without `icon` has no mark in simple-icons and is shown by name only.
 */
export interface Integration {
  id: string;
  name: string;
  kind: 'runtime' | 'platform' | 'observability' | 'delivery' | 'alerting' | 'agents';
  /** Key in ICON_PATHS; omitted when there is no mark to show. */
  icon?: string;
  /** Repository path of a doc that covers it, when there is one. */
  doc?: string;
  /** Where the code or doc that backs the claim lives. */
  evidence: string;
}

export const DOCS_BASE = 'https://github.com/zyvorai/Aether/blob/main/';

export const INTEGRATIONS: Integration[] = [
  { id: 'kubernetes', name: 'Kubernetes', kind: 'runtime', icon: 'kubernetes', doc: 'docs/README.md', evidence: 'src/adapters/kube.rs; README runtime table' },
  { id: 'kubevirt', name: 'KubeVirt', kind: 'runtime', doc: 'docs/README.md', evidence: 'src/spec.rs kubevirt runtime; README runtime table' },
  { id: 'podman', name: 'Podman', kind: 'runtime', icon: 'podman', doc: 'docs/documentation.md', evidence: 'src/runtime.rs; README runtime table' },
  { id: 'docker', name: 'Docker', kind: 'runtime', icon: 'docker', doc: 'docs/documentation.md', evidence: 'src/runtime.rs; README runtime table' },
  { id: 'helm', name: 'Helm', kind: 'delivery', icon: 'helm', doc: 'docs/documentation.md', evidence: 'src/helm.rs (chart export, catalog); aether helm export' },
  { id: 'github', name: 'GitHub', kind: 'delivery', icon: 'github', doc: 'docs/guides/spec-tools.md', evidence: 'src/specci.rs (GitHub Actions snippet), src/gitops.rs' },
  { id: 'gitlab', name: 'GitLab', kind: 'delivery', icon: 'gitlab', doc: 'docs/guides/spec-tools.md', evidence: 'src/specci.rs (GitLab CI snippet)' },
  { id: 'prometheus', name: 'Prometheus', kind: 'observability', icon: 'prometheus', doc: 'docs/user-guide/aether-user-guide.md', evidence: 'src/observability.rs (AETHER_PROMETHEUS_URL query proxy)' },
  { id: 'grafana', name: 'Grafana', kind: 'observability', icon: 'grafana', doc: 'docs/user-guide/aether-user-guide.md', evidence: 'grafana/dashboard.json, scripts/import-grafana-dashboard.sh' },
  { id: 'opentelemetry', name: 'OpenTelemetry', kind: 'observability', icon: 'opentelemetry', evidence: 'src/observability.rs (OTLP trace export via AETHER_OTLP_ENDPOINT)' },
  { id: 'cilium', name: 'Cilium', kind: 'platform', icon: 'cilium', doc: 'docs/architecture/NETWORKING.md', evidence: 'src/kubecluster/cilium.rs; /api/cluster/cilium/hubble' },
  { id: 'eks', name: 'Amazon EKS', kind: 'platform', doc: 'docs/integrations/CLOUD-MATRIX.md', evidence: 'docs/integrations/CLOUD-MATRIX.md (Supported, via kubeconfig); src/discovery/connection.rs' },
  { id: 'gke', name: 'Google GKE', kind: 'platform', doc: 'docs/integrations/CLOUD-MATRIX.md', evidence: 'docs/integrations/CLOUD-MATRIX.md (Supported, via kubeconfig); src/discovery/connection.rs' },
  { id: 'aks', name: 'Azure AKS', kind: 'platform', doc: 'docs/integrations/CLOUD-MATRIX.md', evidence: 'docs/integrations/CLOUD-MATRIX.md (Supported, via kubeconfig); src/discovery/connection.rs' },
  { id: 'slack', name: 'Slack', kind: 'alerting', doc: 'docs/user-guide/aether-user-guide.md', evidence: 'src/events.rs ChannelType::Slack' },
  { id: 'teams', name: 'Microsoft Teams', kind: 'alerting', doc: 'docs/user-guide/aether-user-guide.md', evidence: 'src/events.rs ChannelType::Teams' },
  { id: 'pagerduty', name: 'PagerDuty', kind: 'alerting', icon: 'pagerduty', doc: 'docs/guides/operations/RUNBOOK.md', evidence: 'src/events.rs ChannelType::PagerDuty' },
  { id: 'mcp', name: 'Model Context Protocol', kind: 'agents', icon: 'modelcontextprotocol', evidence: 'src/assistant/mcp.rs; POST /api/mcp' },
];

export const INTEGRATION_NOTE = 'Product names and logos belong to their owners; shown to indicate compatibility, no endorsement implied.';

export function pick(ids?: readonly string[]): Integration[] {
  return ids ? INTEGRATIONS.filter((i) => ids.includes(i.id)) : INTEGRATIONS;
}
