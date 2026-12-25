<div align="center">

<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/aether-lockup-dark.svg">
    <img src="docs/assets/readme/aether-lockup-light.svg" alt="Aether" height="64">
  </picture>
</h1>

<h3>One workload spec for Podman, Kubernetes and KubeVirt.</h3>

<p>Deploy it, see what each runtime would ignore, move it between them, and watch it afterwards.</p>

[![CI](https://github.com/zyvorai/Aether/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/zyvorai/Aether/actions/workflows/ci.yml)
[![Licence: Zyvor Production v2.0](https://img.shields.io/badge/Licence-Zyvor_Production_v2.0-1d1d1f)](LICENSE)
[![Documentation](https://img.shields.io/badge/Docs-zyvorai.github.io-005cc4)](https://zyvorai.github.io/Aether/documentation/)

**[Product page](https://zyvorai.github.io/Aether/)** ·
**[Documentation](https://zyvorai.github.io/Aether/documentation/)** ·
**[Quick start](#quick-start)** ·
**[Limits](#runtime-support-and-limits)** ·
**[30-day trial](mailto:sales@zyvor.dev?subject=Aether%2030-day%20trial)**

<br>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/board-wall-dark.webp">
  <img src="docs/assets/marketing/board-wall-light.webp" width="900" alt="Aether status board with six sample workloads: one not ready with an open incident, one stopped on purpose, one on a change hold, each with a 24 hour uptime strip.">
</picture>

<sub>The status board in wall mode. The real dashboard, showing sample data.</sub>

<br>

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/overview-dark.webp">
  <img src="docs/assets/marketing/overview-light.webp" width="100%" alt="Aether Overview: the top navigation, a health ring showing 87 percent of 23 workloads running, a tile per workload grouped by Kubernetes, Podman and KubeVirt, and a list of things needing attention.">
</picture>
<br><sub>Overview: fleet health and a tile per workload, by runtime (sample data)</sub>
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/events-dark.webp">
  <img src="docs/assets/marketing/events-light.webp" width="100%" alt="Aether Events under the top navigation: a summary strip with warning, info and category counts beside a chart of events over time, above the event list.">
</picture>
<br><sub>Events with a summary strip and a chart over time (sample data)</sub>
</td>
</tr>
</table>

<sub>Dark is the default theme; light and system are in the theme menu.</sub>

<br><br>

<sub>A <a href="https://zyvor.dev"><img src="docs/assets/readme/zyvor-logo.png" alt="" width="14" height="14" align="top"> Zyvor</a> product</sub>

</div>

> [!IMPORTANT]
> Aether is **source-available, not open source**. Under the [Zyvor Production Licence v2.0](LICENSE), a paid Order is required before you copy, build, install, run, modify or deploy it, whatever the purpose. A 30-day trial is available on request from [sales@zyvor.dev](mailto:sales@zyvor.dev) (a paid evaluation Order at no charge). See [Licence and pricing](#licence-and-pricing).

## What it does

| | |
|---|---|
| **One spec** | An `aether/v1` Workload file describes the build, the resources, the network and the runtimes allowed |
| **Portability check** | `aether portability` shows which of your fields each runtime honours, honours partly or ignores, without contacting a runtime |
| **Explained placement** | `aether decide --explain` scores the allowed runtimes on cost, performance, reliability and availability, with reasons |
| **Migration** | Immediate, blue-green, rolling or canary moves between runtimes with health checks, and node-to-node KubeVirt live migration |
| **Status board** | A live tile per managed workload: observed state, uptime strip, open incidents and holds ([guide](docs/guides/operations/STATUS-BOARD.md)) |
| **Operations desk** | Incidents, change feed, action previews, change holds, spec revisions with rollback, reports ([guide](docs/guides/operations/OPERATIONS-DESK.md)) |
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

Every field: [Workload schema](docs/reference/SCHEMA.md).

## Quick start

**Prerequisites**

- An Order or trial (see above).
- A Linux or macOS host with `git` and a C compiler (`build-essential` and `pkg-config` on Ubuntu or Debian).
- Rust: the current stable toolchain from [rustup](https://rustup.rs). CI builds with stable; the container image uses Rust 1.100.
- Node.js 24 with npm, to build the dashboard. This is what CI uses; the locked dashboard dependencies need 22.22 or newer, so the `nodejs` package in Ubuntu 24.04 is too old.
- The runtimes you want to target. Podman is enough for the steps below.

**1. Build from source.** There are no published releases, binaries or Linux packages yet, and the `aether` packages on crates.io and the AUR are unrelated projects.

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
> `aether serve` has a local demo login enabled by default; its credentials are documented in [`src/local_auth.rs`](src/local_auth.rs). Before anyone else can reach the server, set `AETHER_DEMO_AUTH=0`, or your own `AETHER_DEMO_USER` and `AETHER_DEMO_PASSWORD`.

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

Longer walk-throughs: [Installation](docs/getting-started/01-Installation.md) · [Quick Start](docs/getting-started/02-Quick-Start.md) · [CLI reference](docs/guides/cli/CLI-Reference.md)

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
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/timeline-phone-dark.webp">
  <img src="docs/assets/marketing/timeline-phone-light.webp" width="100%" alt="Workload timeline with an incident, a health change and a spec diff showing the effect of a memory change on each runtime.">
</picture>
<br><sub>Timeline and spec diff (sample data)</sub>
</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/preview-phone-dark.webp">
  <img src="docs/assets/marketing/preview-phone-light.webp" width="100%" alt="A change hold, and a delete preview marked blocked because of it.">
</picture>
<br><sub>A hold blocking a delete (sample data)</sub>
</td>
</tr>
</table>

## Runtime support and limits

| Runtime | In `runtime.allow` | `--runtime` and migration target | Needs |
|---|---|---|---|
| Podman | `container` | `podman` | `podman` on the host |
| Docker | no separate value | `docker` | `docker` on the host |
| Kubernetes | `kube` | `kube` | a reachable cluster (kubeconfig) |
| KubeVirt | `kubevirt` | `kubevirt` | a cluster with KubeVirt |

Migration strategies are `immediate`, `blue-green` (default), `rolling` and `canary`. For a running VM, `aether live-migrate <name>` moves it to another node when the spec sets `kubevirt.liveMigration`.

**Know these before you rely on it:**

- Runtimes do not honour the same fields. For example, Podman ignores `ingress` and `scaling`, and KubeVirt ignores health probes. Run `aether portability`.
- A migration moves the workload definition and process. It does **not** copy volume data or databases, keep IP addresses or update DNS ([limits matrix](docs/guides/migration/MIGRATION-INTERNALS.md#limits-matrix)).
- Rolling and canary percentages are health-gated steps; Aether does not split live traffic between runtimes. Blue-green waits up to 30 seconds before removing the source.
- The status board and operations features have been verified against a test double for Podman only, not against real runtimes.
- Changes made outside Aether (`kubectl`, `podman`) are not recorded, holds do not stop them, and a rollback restores the spec, not volume data.
- Audit hash checks catch careless edits, not an attacker who can rewrite the file and recompute them.
- Some "apply" actions behind the intelligence panels are not implemented; they are reported as skipped.
- Runtime scores are rule-based estimates from the spec, not benchmarks.

## Works with

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/integrations-dark.svg">
  <img src="docs/assets/readme/integrations-light.svg" width="100%" alt="Works with: Kubernetes, KubeVirt, Podman, Docker, Helm, GitHub, GitLab, Prometheus, Grafana, OpenTelemetry, Cilium, Amazon EKS, Google GKE, Azure AKS, Slack, Microsoft Teams, PagerDuty and the Model Context Protocol.">
</picture>

Each of these has code or a documented path in this repository: the runtimes in the table above, [cloud Kubernetes via kubeconfig](docs/integrations/CLOUD-MATRIX.md), [CI snippets for GitHub and GitLab](docs/guides/spec-tools.md), Prometheus queries and the Grafana dashboard, OpenTelemetry trace export, Slack, Teams and PagerDuty alert channels, and the MCP server at `/api/mcp`. The cloud entries mean a managed Kubernetes cluster reached through its kubeconfig. Aether has no connector that calls a cloud provider's own API. Product names and logos belong to their owners; shown to indicate compatibility, no endorsement implied.

## Documentation

| Want… | Go here |
|-------|---------|
| Everything, searchable | [Documentation site](https://zyvorai.github.io/Aether/documentation/) · [index in this repository](docs/documentation.md) |
| Full feature map | [User Guide](docs/user-guide/aether-user-guide.md) · [PDF](docs/user-guide/aether-user-guide.pdf) |
| Offline spec checks | [Lint, portability, plan, merge, render](docs/guides/spec-tools.md) |
| Migration | [Migration internals](docs/guides/migration/MIGRATION-INTERNALS.md) · [Stateful portability](docs/guides/migration/STATEFUL-PORTABILITY.md) |
| Scoring and intent | [Decision engine](docs/guides/decision-engine/SCORING.md) |
| API | [REST API reference](docs/reference/api/API-Reference.md) |
| Why Aether, container image, dashboard, Zyvor stack | [Project reference](docs/reference/PROJECT-REFERENCE.md) · [Architecture](docs/architecture/ARCHITECTURE.md) |
| What changed | [CHANGELOG](CHANGELOG.md) (version 0.5.0) |
| Shipped and planned | [Roadmap](docs/ROADMAP.md) |

## Development

```bash
make ci          # tests + clippy + dashboard build + vitest
cargo test
cargo clippy --all-targets --all-features
cd web/dashboard && npm run test && npm run check:hex-surfaces
```

Development and testing are uses under the licence too. Please contact [sales@zyvor.dev](mailto:sales@zyvor.dev) before sending a contribution; see [CONTRIBUTING.md](CONTRIBUTING.md). Commits follow Conventional Commits (`feat:`, `fix:`, `docs:`).

## Licence and pricing

**Free, with no order** ([Aether Free Use Addendum](FREE-USE-ADDENDUM.md)): evaluate on any number of nodes for 60 days (no production use), or run up to 3 nodes, production included. This applies where other text here says a paid order is needed.

Aether is source-available under the [Zyvor Production Licence v2.0](LICENSE) (see [NOTICE](NOTICE)). A 30-day trial is available on request from sales@zyvor.dev (a paid evaluation Order at no charge); production and any other use needs a paid Order under the Zyvor Production Licence v2.0. Buy: [zyvor.dev/buy](https://zyvor.dev/buy).

**Price:** INR 59,999 per node per year incl. 18% GST in India; US$605 per node per year excl. tax elsewhere. Buy: [zyvor.dev/buy](https://zyvor.dev/buy#aether). Orders of USD 5,000 or more and quotes are invoiced in USD through Skydo.

**Licence key (30-day trial).** Aether verifies a signed licence key (`ZYV1.`, checked offline against a public key built in; nothing is sent to Zyvor). A 30-day trial key from [sales@zyvor.dev](mailto:sales@zyvor.dev) lets you evaluate the software in production for 30 days; no data is lost when it ends. Set `AETHER_LICENCE_KEY` or put the key in `~/.config/aether/licence.key` (or the file named by `AETHER_LICENCE_FILE`); `GET /api/licence` reports `licensed`, `trial`, `licence_expired`, `unlicensed` or `invalid`.

**Zyvor Enterprise** adds what production teams ask for: supported releases, deployment and upgrade guidance, priority incident triage, a named technical contact and 24x7 critical intake. One Zyvor Support meter per node per year: USD 600 (INR 59,999 in India incl. 18% GST), Supported Plus USD 1,200 (INR 119,999). Plans and terms: [docs/SUBSCRIPTION-MODEL.md](docs/SUBSCRIPTION-MODEL.md) · [Buy / get a quote](https://zyvor.dev/buy) · [Pricing](https://zyvor.dev/pricing) · [sales@zyvor.dev](mailto:sales@zyvor.dev).

Confidential computing (**Ragnarok**) is a separate Zyvor product and is **not** shipped in this repository.

## Support

If Aether helps you, you can donate any amount you like: <https://zyvor.dev/donate>. A donation is voluntary and supports development and maintenance. It is not a purchase: it buys no support, SLA, features, priority or license, and it is not tax-deductible (Zyvor AI Labs Private Limited is a company, not a charity). Support contracts are separate: [sales@zyvor.dev](mailto:sales@zyvor.dev).

---

<div align="center">

**[Product page](https://zyvorai.github.io/Aether/)** ·
**[Book a demo](https://zyvor.dev/schedule)** ·
**[30-day PoC](https://zyvor.dev/poc)** ·
**[zyvor.dev](https://zyvor.dev)**

<sub>By Zyvor AI Labs Private Limited. Podman, Docker, Kubernetes and KubeVirt are trademarks of their respective owners.</sub>

</div>
