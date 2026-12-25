# Aether overview

Features, the workload file, the full source build and walk-through, operating commands, integrations and development.

[Back to the README](https://github.com/zyvorai/Aether#readme)

## What it does

| | |
|---|---|
| **One spec** | An `aether/v1` Workload file describes the build, the resources, the network and the runtimes allowed |
| **Portability check** | `aether portability` shows which of your fields each runtime honours, honours partly or ignores, without contacting a runtime |
| **Explained placement** | `aether decide --explain` scores the allowed runtimes on cost, performance, reliability and availability, with reasons |
| **Migration** | Immediate, blue-green, rolling or canary moves between runtimes with health checks, and node-to-node KubeVirt live migration |
| **Status board** | A live tile per managed workload: observed state, uptime strip, open incidents and holds ([guide](guides/operations/STATUS-BOARD.md)) |
| **Operations desk** | Incidents, change feed, action previews, change holds, spec revisions with rollback, reports ([guide](guides/operations/OPERATIONS-DESK.md)) |
| **Four surfaces** | Command line, terminal UI, web dashboard, and a REST API with server-sent events and Prometheus metrics |
| **Governance** | Admin / Operator / Viewer roles, OIDC / SAML / LDAP sign-in, hash-checked audit trail, AES-256-GCM secrets |

## The whole contract

```yaml
apiVersion: aether/v1
kind: Workload
metadata:
  name: demo-webserver
  owner: team
  project: demo
build:
  context: "."
  dockerfile: Dockerfile
  registry: localhost
requirements:
  cpu: "500m"
  memory: 256Mi
  storage: 1Gi
runtime:
  preferred: auto
  allow: [container, kube, kubevirt]   # container = Podman
network:
  service: true
  ports:
    - containerPort: 8080
      servicePort: 80
```

Every field: [Workload schema](reference/SCHEMA.md).

## Quick start

**Prerequisites**

- An Order or trial (see above).
- A Linux or macOS host with `git` and a C compiler (`build-essential` and `pkg-config` on Ubuntu or Debian).
- Rust: the current stable toolchain from [rustup](https://rustup.rs). CI builds with stable; the container image uses Rust 1.100.
- Node.js 24 with npm, to build the dashboard. This is what CI uses; the locked dashboard dependencies need 22.22 or newer, so the `nodejs` package in Ubuntu 24.04 is too old.
- The runtimes you want to target. Podman is enough for the steps below.

**1. Build from source.** The v0.5.0 release has no binaries or Linux packages attached, and the `aether` packages on crates.io and the AUR are unrelated projects.

```bash
git clone https://github.com/zyvorai/Aether.git && cd Aether
(cd web/dashboard && npm ci && npm run build)   # the dashboard is embedded in the binary
cargo build --release
sudo install -m 0755 target/release/aether /usr/local/bin/aether
```

**2. Write a spec and check it.** Nothing is deployed in this step.

```bash
mkdir ../hello && cd ../hello
aether init                  # writes workload.yaml (name: hello-world)
aether validate
aether lint
aether portability
aether decide --explain
```

**3. Deploy and look.** This needs Podman, and a `Dockerfile` in this directory for an app that listens on port 8080. If you have none, this one serves the nginx welcome page on that port:

```bash
echo 'FROM docker.io/nginxinc/nginx-unprivileged:alpine' > Dockerfile
aether run --runtime podman
aether list
aether status hello-world
aether logs hello-world
aether serve                 # dashboard and API on http://127.0.0.1:5090 (Ctrl+C to stop)
```

> [!WARNING]
> `aether serve` has a local demo login enabled by default; its credentials are documented in [`src/local_auth.rs`](https://github.com/zyvorai/Aether/blob/main/src/local_auth.rs). Before anyone else can reach the server, set `AETHER_DEMO_AUTH=0`, or your own `AETHER_DEMO_USER` and `AETHER_DEMO_PASSWORD`.

**4. Move it, then clean up.** The target cluster must be reachable and able to pull the image (set `build.registry` to a registry it can reach, and `build.push: true`).

```bash
aether migrate hello-world kube --strategy blue-green
aether delete hello-world          # asks you to confirm
```

In a script or CI job, put `--yes` before the subcommand: `aether --yes delete hello-world`. With `--quiet` or `--json` and no `--yes`, the delete is cancelled.

**5. Uninstall.** Delete your workloads first, so that nothing is left running, then remove the binary and, if you no longer want the recorded state, the data directory:

```bash
sudo rm /usr/local/bin/aether
rm -rf ~/.aether             # workload state, history, audit trail and stored secrets
```

Longer walk-throughs: [Installation](getting-started/01-Installation.md) · [Quick Start](getting-started/02-Quick-Start.md) · [CLI reference](guides/cli/CLI-Reference.md)

## Operate

```bash
aether attention                            # open incidents, failed operations, unapplied spec edits
aether changes --since 24h                  # one feed of deploys, operations, warnings and incidents
aether timeline hello-world --since 7d      # everything recorded about one workload
aether incidents show 1                     # an incident and the changes before it
aether explain hello-world                  # why it runs there, health, ignored spec fields
aether preview hello-world --delete         # what an action would do; changes nothing
aether history hello-world                  # applied revisions; `rollback --revision N` re-applies one
aether hold set hello-world --reason "release freeze" --for 8h
aether ops-report --since 7d                # Markdown, HTML or JSON
```

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/marketing/timeline-phone-dark.webp">
  <img src="assets/marketing/timeline-phone-light.webp" width="100%" alt="Workload timeline with an incident, a health change and a spec diff showing the effect of a memory change on each runtime.">
</picture>
<br/><sub>Timeline and spec diff (sample data)</sub>
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/marketing/preview-phone-dark.webp">
  <img src="assets/marketing/preview-phone-light.webp" width="100%" alt="A change hold, and a delete preview marked blocked because of it.">
</picture>
<br/><sub>A hold blocking a delete (sample data)</sub>
</td>
</tr>
</table>

## Works with

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/readme/integrations-dark.svg">
  <img src="assets/readme/integrations-light.svg" width="100%" alt="Works with: Kubernetes, KubeVirt, Podman, Docker, Helm, GitHub, GitLab, Prometheus, Grafana, OpenTelemetry, Cilium, Amazon EKS, Google GKE, Azure AKS, Slack, Microsoft Teams, PagerDuty and the Model Context Protocol.">
</picture>

Each of these has code or a documented path in this repository: the runtimes in the table above, [cloud Kubernetes via kubeconfig](integrations/CLOUD-MATRIX.md), [CI snippets for GitHub and GitLab](guides/spec-tools.md), Prometheus queries and the Grafana dashboard, OpenTelemetry trace export, Slack, Teams and PagerDuty alert channels, and the MCP server at `/api/mcp`. The cloud entries mean a managed Kubernetes cluster reached through its kubeconfig. Aether has no connector that calls a cloud provider's own API. Product names and logos belong to their owners; shown to indicate compatibility, no endorsement implied.

## Development

```bash
make ci          # tests + clippy + dashboard build + vitest
cargo test
cargo clippy --all-targets --all-features
cd web/dashboard && npm run test && npm run check:hex-surfaces
```

Development and testing are uses under the licence too. Please contact [sales@zyvor.dev](mailto:sales@zyvor.dev) before sending a contribution; see [CONTRIBUTING.md](https://github.com/zyvorai/Aether/blob/main/CONTRIBUTING.md). Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`).
