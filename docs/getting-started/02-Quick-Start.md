---
hero:
  eyebrow: GETTING STARTED
  title: 🚀 Quick Start Guide
  tone: emerald
  lead: Deploy your first workload. From YAML spec to running instance with status,
    logs, migration, and a TUI dashboard.
---

## 📖 Table of Contents

- [Prerequisites Checklist](#-prerequisites-checklist)
- [Step 1: Install aether](#-step-1-install-aether)
- [Step 2: Create Your First Workload Spec](#-step-2-create-your-first-workload-spec)
- [Step 3: Validate the Spec](#-step-3-validate-the-spec)
- [Step 4: Build the Image](#-step-4-build-the-image)
- [Step 5: Deploy the Workload](#-step-5-deploy-the-workload)
- [Step 6: Check Status and View Logs](#-step-6-check-status-and-view-logs)
- [Step 7: Migrate to Another Runtime](#-step-7-migrate-to-another-runtime)
- [Step 8: Launch the TUI Dashboard](#-step-8-launch-the-tui-dashboard)
- [Step 9: Explore More Features](#-step-9-explore-more-features)
- [Step 10: Clean Up](#-step-10-clean-up)
- [Next Steps](#-next-steps)

---

## ✅ Prerequisites Checklist

Before you begin, make sure you have:

- [ ] **aether** installed ([Installation Guide](01-Installation.md))
- [ ] **Podman** available (recommended for local dev): `podman --version`
- [ ] A text editor for YAML files
- [ ] A simple `Dockerfile` in your project directory (or use the example below)

> **Don't have Podman?** Install it with `sudo dnf install podman` (Fedora) or
> `sudo apt install podman` (Ubuntu/Debian).

---

## 📥 Step 1: Install aether

Build from source as described in the [Installation Guide](01-Installation.md)
(it needs current stable Rust and Node.js 24; there are no published binaries):

```bash
git clone https://github.com/zyvorai/Aether.git
cd Aether
(cd web/dashboard && npm ci && npm run build)
cargo build --release
sudo install -m 0755 target/release/aether /usr/local/bin/aether
```

Verify, then move to a new project directory:

```bash
aether --version
mkdir ../hello-web && cd ../hello-web
```

---

## 📝 Step 2: Create Your First Workload Spec

Create a file called `workload.yaml` in your project directory:

```yaml
apiVersion: aether/v1
kind: Workload

metadata:
  name: hello-web
  owner: my-team
  project: quickstart
  labels:
    environment: development
    tier: frontend

build:
  context: .
  dockerfile: Dockerfile
  registry: localhost

requirements:
  cpu: "1"
  memory: 512Mi
  storage: 1Gi

runtime:
  preferred: auto
  allow:
    - container
    - kube

network:
  service: true
  serviceType: ClusterIP
  ports:
    - containerPort: 8080
      servicePort: 8080
      protocol: TCP

health:
  httpGet:
    path: /
    port: 8080
  initialDelaySeconds: 5
  periodSeconds: 10

scaling:
  minReplicas: 1
  maxReplicas: 4
  targetCPUPercent: 70
```

If you don't have a `Dockerfile`, create a minimal one:

```dockerfile
# Serves the nginx welcome page on port 8080
FROM docker.io/nginxinc/nginx-unprivileged:alpine
```

> **Tip:** You can also generate a spec from a built-in template:
>
> ```bash
> aether template web-app --workload-name hello-web --output workload.yaml
> ```

---

## ✔️ Step 3: Validate the Spec

Check that your YAML is structurally correct:

```bash
aether validate
```

Validation checks:
- Required fields are present (`apiVersion`, `kind`, `metadata`, `build`, `requirements`, `runtime`)
- Resource values are parseable (`cpu`, `memory`, `storage`)
- Runtime preferences reference valid targets
- Port mappings are consistent

### Validate with a Specific File

```bash
aether validate --spec path/to/my-workload.yaml
```

---

## 🔨 Step 4: Build the Image

Build the container image from your Dockerfile:

```bash
aether build
```

Aether uses the runtime's native build tooling:
- **Podman** -- `podman build`
- **Kubernetes** -- builds locally and pushes to the configured registry

---

## 🚀 Step 5: Deploy the Workload

Deploy your workload to a runtime:

```bash
# Auto-select the runtime (rule-based score)
aether run

# Or specify a runtime explicitly
aether run --runtime podman

# Preview without deploying (dry run)
aether run --dry-run
```

### Runtime Selection

When you use `--runtime auto` (the default for `preferred: auto`), aether's
rule-based scoring engine evaluates all allowed runtimes and picks the best match based
on your resource requirements, runtime availability, and workload characteristics.

You can see the full scoring breakdown with:

```bash
aether recommend
```

---

## 📊 Step 6: Check Status and View Logs

### Status

```bash
aether status hello-web
```

### Logs

```bash
# View recent logs
aether logs hello-web

# Follow logs in real time
aether logs hello-web --follow
```

### List All Workloads

```bash
# Table format (default)
aether list

# JSON for scripting
aether list --output json

# YAML format
aether list --output yaml

# Wide table with extra columns
aether list --output wide
```

---

## 🔄 Step 7: Migrate to Another Runtime

Move your workload from one runtime to another. The target cluster must be able
to pull the image (set `build.registry` to a registry it can reach, and
`build.push: true`):

```bash
# Blue-green migration (recommended for production)
aether migrate hello-web kubernetes --strategy blue-green

# Rolling migration (health-gated steps)
aether migrate hello-web kube --strategy rolling

# Immediate migration (brief downtime, fastest)
aether migrate hello-web kube --strategy immediate
```

### Migration Strategies Compared

| Strategy | How It Works |
|----------|--------------|
| **Blue-Green** | Deploys the target alongside the source, validates it, then removes the source |
| **Rolling** | Deploys the target, then advances in health-gated percentage steps |
| **Canary** | Like rolling, with configured canary steps |
| **Immediate** | Stops the source first, then starts the target, so there is downtime |

Aether does not split live traffic between runtimes, update DNS or copy volume
data. See the [limits matrix](../guides/migration/MIGRATION-INTERNALS.md#limits-matrix).

### Get AI Migration Advice

Before migrating, ask for recommendations:

```bash
aether migration-advice hello-web kubernetes
```

This shows recommended strategy, estimated downtime, risk level, and timing advice.

### Verify After Migration

```bash
aether status hello-web
# Runtime should now show "kubernetes"

aether diff hello-web
# Compare spec vs stored vs live state
```

---

## 🖥️ Step 8: Launch the TUI Dashboard

Open the interactive terminal UI for a real-time view of all workloads:

```bash
aether tui
```

### TUI Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Up` / `Down` | Navigate workload list |
| `/` | Search and filter workloads |
| `Enter` / `l` | View logs for selected workload |
| `r` | Refresh data |
| `Esc` | Clear the search or leave a view |
| `q` | Quit dashboard |

> **Alternative:** Start the web dashboard instead:
>
> ```bash
> aether serve
> # Open http://localhost:5090 in your browser
> ```

---

## 🔍 Step 9: Explore More Features

Now that you have a running workload, try these features:

### Cost Estimation

```bash
# Compare costs across cloud providers
aether cost --provider all
```

### Health Check History

```bash
# View health timeline
aether health show hello-web

# Summary only
aether health show hello-web --summary
```

### Drift Detection

```bash
# Check if live state matches spec
aether drift hello-web

# Auto-reconcile any drift
aether drift hello-web --reconcile
```

### Policy Check

```bash
# Check against production policies
aether policy-check --policy production
```

### Deploy Multiple Workloads with Compose

Create `aether-compose.yaml`:

```yaml
version: "1"
workloads:
  database:
    spec: ./specs/database.yaml
    runtime: container
    env:
      POSTGRES_DB: myapp
      POSTGRES_USER: admin

  api:
    spec: ./specs/api.yaml
    runtime: kube
    depends_on:
      - database
    env:
      DATABASE_URL: postgres://admin@database:5432/myapp

  web:
    spec: ./specs/web.yaml
    depends_on:
      - api
```

```bash
# Validate the compose file
aether compose validate

# Deploy all workloads in dependency order
aether compose up

# Tear down everything
aether compose down
```

### Backup State

```bash
# Create a named backup
aether backup --name before-upgrade --description "Pre-upgrade snapshot"

# List backups
aether list-backups

# Restore if needed
aether restore ~/.aether/backups/before-upgrade.json
```

### Secrets Management

```bash
# Create a secret namespace
aether secrets create app-secrets --namespace production

# Store encrypted values (AES-256)
aether secrets set app-secrets DB_PASSWORD "s3cure-p@ss"
aether secrets set app-secrets API_KEY "sk-12345"

# Retrieve a value
aether secrets get app-secrets DB_PASSWORD

# Audit rotation status
aether secrets audit
```

---

## 🧹 Step 10: Clean Up

When you're done experimenting:

```bash
# Stop the workload
aether stop hello-web

# Delete the workload and clean up (asks you to confirm)
aether delete hello-web

# Verify
aether list
```

In a script, put `--yes` before the subcommand: `aether --yes delete hello-web`.

---

## 🔗 Next Steps

| What | Where |
|------|-------|
| Detailed beginner tutorial | [Beginner Tutorial](../tutorials/01-beginner-deployment.md) |
| Multi-workload compose | [Compose Guide](../features/compose.md) |
| All CLI commands | [CLI Reference](../guides/cli/CLI-Reference.md) or `aether help-all` |
| Migration checklist | [Migration Checklist](../guides/operations/MIGRATION_CHECKLIST.md) |
| REST API and web dashboard | [Web UI Guide](../reference/WEBUI.md) |
| Security and secrets | [Security Guide](../features/security.md) |
| CI/CD integration | [CI/CD Guide](../guides/operations/CICD.md) |
| Full documentation index | [Documentation Index](../documentation.md) |
| Documentation hub | [README](https://github.com/zyvorai/Aether/blob/main/docs/README.md) |

---

## 🃏 Quick Command Reference

```bash
# Lifecycle
aether init                          # Setup wizard
aether validate                      # Validate spec
aether build                         # Build image
aether run [--runtime <rt>]          # Deploy
aether status <name>                 # Check status
aether logs <name> [--follow]        # View logs
aether stop <name>                   # Stop
aether delete <name>                 # Delete
aether list                          # List all

# Migration
aether migrate <name> <target> --strategy blue-green
aether migration-advice <name> <target>
aether rollback <name>

# Observability
aether tui                           # Terminal dashboard
aether serve                         # Web dashboard + API
aether health show <name>            # Health history
aether metrics                       # Prometheus export

# Operations
aether compose up                    # Deploy stack
aether backup                        # Backup state
aether secrets list                  # List secrets
aether drift <name>                  # Detect drift
aether policy-check                  # Check policies
```

---

*aether v0.5.0 -- Universal Runtime Control Plane*
