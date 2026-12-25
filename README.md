<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/social/aether-banner-dark.png">
  <img src="docs/social/aether-banner-light.png" width="840" alt="Aether: one workload spec for Podman, Kubernetes and KubeVirt.">
</picture>

[![CI](https://github.com/zyvorai/Aether/actions/workflows/ci.yml/badge.svg)](https://github.com/zyvorai/Aether/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/zyvorai/Aether?label=release&color=0071e3)](https://github.com/zyvorai/Aether/releases)
[![License: Zyvor Production Licence v2.0](https://img.shields.io/badge/license-Zyvor_Production_Licence_v2.0-0071e3)](LICENSE)

[Quickstart](#quickstart) &nbsp;·&nbsp; [Documentation](https://zyvorai.github.io/Aether/documentation/) &nbsp;·&nbsp; [Overview](docs/OVERVIEW.md) &nbsp;·&nbsp; [Website](https://zyvorai.github.io/Aether/)

</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/marketing/board-wall-dark.webp">
  <img src="docs/assets/marketing/board-wall-light.webp" width="100%" alt="Aether status board with six sample workloads: one not ready with an open incident, one stopped on purpose, one on a change hold, each with a 24 hour uptime strip.">
</picture>

Aether takes one workload file, deploys it, shows what each runtime would ignore, moves it between runtimes and watches it afterwards. The screenshot is the real dashboard with sample data.

> [!IMPORTANT]
> Aether is **source-available, not open source**. Under the [Zyvor Production Licence v2.0](LICENSE), the [Free Use Addendum](FREE-USE-ADDENDUM.md) lets you evaluate for 60 days and use up to 3 nodes, production included, without an Order; beyond that a paid Order is required. Under the [Free Use Addendum](FREE-USE-ADDENDUM.md), evaluation is free for 60 days on any number of nodes (no production use), and use on up to 3 nodes for your own internal operations, production included, is free; beyond that a paid Order is needed. See [Licence and pricing](#licence-and-pricing).

<a id="quick-start"></a>

## Quickstart

On Linux or macOS with `git`, a C compiler, stable Rust, Node.js 24 and Podman. There are no released binaries, so build from source.

```bash
git clone https://github.com/zyvorai/Aether.git && cd Aether
(cd web/dashboard && npm ci && npm run build)   # the dashboard is embedded in the binary
cargo build --release
sudo install -m 0755 target/release/aether /usr/local/bin/aether

mkdir ../hello && cd ../hello
aether init                  # writes workload.yaml (name: hello-world)
aether validate
aether portability           # what each runtime honours or ignores; deploys nothing
```

Deploying, the dashboard (change its demo login first), migrating and uninstalling: [full walk-through](docs/OVERVIEW.md#quick-start).

## What you get

| Feature | What it does |
|---|---|
| **One spec** | An `aether/v1` Workload file describes build, resources, network and allowed runtimes. [Schema](docs/reference/SCHEMA.md) |
| **Portability check** | `aether portability` shows which fields each runtime honours, honours partly or ignores |
| **Explained placement** | `aether decide --explain` scores the allowed runtimes, with reasons |
| **Migration** | Immediate, blue-green, rolling or canary moves with health checks, and KubeVirt live migration |
| **Status board** | A live tile per workload with uptime, incidents and holds. [Guide](docs/guides/operations/STATUS-BOARD.md) |
| **Operations desk** | Incidents, change feed, previews, holds, revisions with rollback. [Guide](docs/guides/operations/OPERATIONS-DESK.md) |
| **Governance** | Roles, OIDC / SAML / LDAP sign-in, hash-checked audit trail, encrypted secrets |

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
| What changed | [CHANGELOG](CHANGELOG.md) |
| Shipped and planned | [Roadmap](docs/ROADMAP.md) |

## Licence and pricing

**Free, with no order** ([Aether Free Use Addendum](FREE-USE-ADDENDUM.md)): evaluate on any number of nodes for 60 days (no production use), or run up to 3 nodes, production included. This applies where other text here says a paid order is needed.

Aether is source-available under the [Zyvor Production Licence v2.0](LICENSE) (see [NOTICE](NOTICE)). Under the [Free Use Addendum](FREE-USE-ADDENDUM.md), evaluation is free for 60 days on any number of nodes (no production use), and use on up to 3 nodes for your own internal operations, production included, is free; beyond that a paid Order is needed. Buy: [zyvor.dev/buy](https://zyvor.dev/buy).

**Price:** INR 59,999 per node per year incl. 18% GST in India; US$605 per node per year excl. tax elsewhere. Buy: [zyvor.dev/buy](https://zyvor.dev/buy#aether). Orders of USD 5,000 or more and quotes are invoiced in USD through Skydo.

**Licence key (30-day trial).** Aether verifies a signed licence key (`ZYV1.`, checked offline against a public key built in; nothing is sent to Zyvor). A 30-day trial key from [sales@zyvor.dev](mailto:sales@zyvor.dev) lets you evaluate the software in production for 30 days; no data is lost when it ends. Set `AETHER_LICENCE_KEY` or put the key in `~/.config/aether/licence.key` (or the file named by `AETHER_LICENCE_FILE`); `GET /api/licence` reports `licensed`, `trial`, `licence_expired`, `unlicensed` or `invalid`.

**Zyvor Enterprise** adds what production teams ask for: supported releases, deployment and upgrade guidance, priority incident triage, a named technical contact and 24x7 critical intake. One Zyvor Support meter per node per year: USD 600 (INR 59,999 in India incl. 18% GST), Supported Plus USD 1,200 (INR 119,999). Plans and terms: [docs/SUBSCRIPTION-MODEL.md](docs/SUBSCRIPTION-MODEL.md) · [Buy / get a quote](https://zyvor.dev/buy) · [Pricing](https://zyvor.dev/pricing) · [sales@zyvor.dev](mailto:sales@zyvor.dev).

Confidential computing (**Ragnarok**) is a separate Zyvor product and is **not** shipped in this repository.

## Support

If Aether helps you, you can donate any amount you like: <https://zyvor.dev/donate>. A donation is voluntary and supports development and maintenance. It is not a purchase: it buys no support, SLA, features, priority or license, and it is not tax-deductible (Zyvor AI Labs Private Limited is a company, not a charity). Support contracts are separate: [sales@zyvor.dev](mailto:sales@zyvor.dev).

<sub>Podman, Docker, Kubernetes and KubeVirt are trademarks of their respective owners.</sub>
