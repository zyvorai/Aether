// Copyright 2026 ZyvorAI Labs Private Limited
// SPDX-License-Identifier: LicenseRef-Zyvor-Production-2.0

// A stylised, non-interactive mini console for the sign-in hero. The figures are
// illustrative, never read from the server: the page is shown before anyone is
// signed in, so it must not depend on (or leak) real data.

const RUNTIMES = [
  { name: 'Podman', tone: 'sky', value: 82, count: 14 },
  { name: 'Kubernetes', tone: 'violet', value: 64, count: 38 },
  { name: 'KubeVirt', tone: 'teal', value: 47, count: 9 },
] as const;

const SPARK = [34, 38, 36, 44, 41, 52, 49, 58, 55, 63, 60, 71, 68, 74];

function sparkPath(values: readonly number[], w: number, h: number): { line: string; area: string } {
  const max = Math.max(...values);
  const min = Math.min(...values);
  const step = w / (values.length - 1);
  const pts = values.map((v, i) => [i * step, h - ((v - min) / (max - min || 1)) * (h - 6) - 3] as const);
  const line = pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  return { line, area: `${line} L${w} ${h} L0 ${h} Z` };
}

export default function LoginPreview() {
  const { line, area } = sparkPath(SPARK, 240, 56);
  const circumference = 2 * Math.PI * 26;
  const healthy = 96;
  return (
    <div className="login-preview" role="img" aria-label="Illustration of the Aether console: runtime health, placement and throughput">
      <div className="login-preview-bar" aria-hidden>
        <span /><span /><span />
        <em>Fleet overview</em>
      </div>
      <div className="login-preview-body" aria-hidden>
        <div className="login-preview-ring">
          <svg viewBox="0 0 64 64" width="84" height="84">
            <circle cx="32" cy="32" r="26" className="login-preview-ring-track" />
            <circle
              cx="32"
              cy="32"
              r="26"
              className="login-preview-ring-value"
              strokeDasharray={`${(circumference * healthy) / 100} ${circumference}`}
              transform="rotate(-90 32 32)"
            />
          </svg>
          <div>
            <strong>{healthy}%</strong>
            <span>healthy</span>
          </div>
        </div>
        <ul className="login-preview-rows">
          {RUNTIMES.map((r) => (
            <li key={r.name} data-tone={r.tone}>
              <span className="login-preview-name">{r.name}</span>
              <span className="login-preview-track">
                <i style={{ width: `${r.value}%` }} />
              </span>
              <span className="login-preview-count">{r.count}</span>
            </li>
          ))}
        </ul>
        <div className="login-preview-spark">
          <span>Deploys this week</span>
          <svg viewBox="0 0 240 56" preserveAspectRatio="none" width="100%" height="56">
            <path d={area} className="login-preview-spark-area" />
            <path d={line} className="login-preview-spark-line" />
          </svg>
        </div>
      </div>
    </div>
  );
}
