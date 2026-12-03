---
hero:
  eyebrow: GETTING STARTED
  title: 🛠️ Installation Guide
  tone: emerald
  lead: Install aether -- the Universal Runtime Control Plane -- from source, with your
    own container image, or with Helm.
---

## 📖 Table of Contents

- [Prerequisites](#-prerequisites)
- [Option 1: Build from Source](#-option-1-build-from-source)
- [Published Downloads](#-published-downloads)
- [Option 2: Cargo Install](#-option-2-cargo-install)
- [Option 3: Container Image](#-option-3-container-image)
- [Option 4: Helm Chart (Kubernetes)](#-option-4-helm-chart-kubernetes)
- [Shell Completions](#-shell-completions)
- [First-Time Setup Wizard](#-first-time-setup-wizard)
- [Verify Installation](#-verify-installation)
- [Troubleshooting](#-troubleshooting)
- [Uninstall](#-uninstall)
- [Next Steps](#-next-steps)

---

## 📋 Prerequisites

### Build Requirements

| Requirement | What you need |
|-------------|---------------|
| **Operating system** | Linux or macOS |
| **Build tools** | `git` and a C compiler (`sudo apt install git build-essential pkg-config` on Debian/Ubuntu) |
| **Rust toolchain** | Current stable, from [rustup](https://rustup.rs). CI builds with stable; the container image uses Rust 1.100 |
| **Node.js** | 24 with npm, as used by CI. The locked dashboard dependencies need 22.22 or newer, so the Ubuntu 24.04 `nodejs` package is too old |

A release build needs several gigabytes of free disk space for `target/`.

### Runtime Dependencies

Install the runtimes you plan to target. You only need the ones you will use:

| Runtime | Required Tools | Installation |
|---------|---------------|--------------|
| 🐳 **Podman** (container) | `podman` | `sudo dnf install podman` or `sudo apt install podman` |
| ☸️ **Kubernetes** | `kubectl` | [kubernetes.io/docs/tasks/tools](https://kubernetes.io/docs/tasks/tools/) |
| 🖥️ **KubeVirt** | `kubectl` + `virtctl` | [kubevirt.io/user-guide](https://kubevirt.io/user-guide/) |

> **Tip:** For local development, start with Podman only. You can add Kubernetes
> and other runtimes later without reinstalling aether.

### Verify Prerequisites

```bash
# Check the toolchains
rustc --version    # current stable
node --version     # v24.x

# Check available runtimes
which podman       # Container runtime
which kubectl      # Kubernetes CLI
which virtctl      # KubeVirt CLI (optional)
```

---

## 🔨 Option 1: Build from Source

```bash
# 1. Clone the repository
git clone https://github.com/zyvorai/Aether.git
cd Aether

# 2. Build the dashboard (it is embedded in the binary), then the release binary
(cd web/dashboard && npm ci && npm run build)
cargo build --release

# 3. Install to your PATH
sudo install -m 0755 target/release/aether /usr/local/bin/aether

# 4. Verify
aether --version
```

If you skip the dashboard build and npm is not available, `cargo build` still
succeeds but embeds a placeholder page instead of the web dashboard.

### Build Options

```bash
# Debug build (faster compilation, slower runtime)
cargo build

# Run tests before installing
cargo test --release
```

---

## 📦 Published Downloads

There are no published releases yet: no binaries, `.deb` or `.rpm` packages, or
crates.io package. The `aether` packages on crates.io and in the Arch User
Repository are unrelated projects; do not install them expecting this software.

---

## 📥 Option 2: Cargo Install

From a clone of the repository, after the dashboard build in Option 1:

```bash
cargo install --path .
aether --version
```

> **Note:** `cargo install` places the binary in `~/.cargo/bin/`. Make sure this
> directory is in your `$PATH`.

---

## 🐳 Option 3: Container Image

The `ghcr.io/zyvorai/aether` image is not publicly available (to request access,
write to sales@zyvor.dev). You can build the image from a clone:

```bash
docker build -f Dockerfile.aether -t aether:latest .
# or: podman build -f Dockerfile.aether -t aether:latest .

docker run --rm aether:latest --version
```

### Create a Shell Alias

Add this to your `~/.bashrc` or `~/.zshrc`:

```bash
alias aether='podman run --rm -it \
  -v ~/.aether:/root/.aether \
  -v ~/.kube:/root/.kube:ro \
  -v /run/podman/podman.sock:/run/podman/podman.sock \
  -v "$(pwd):/work" -w /work \
  aether:latest'
```

> **Note:** When running in a container, aether needs access to the host's
> runtime sockets and kubeconfig. The runtime image does not include the
> `podman` command, so use a host install to deploy with Podman.

---

## ⎈ Option 4: Helm Chart (Kubernetes)

The chart is in this repository; neither the OCI chart nor the default image is
public. Build the image (Option 3), push it to a registry your cluster can pull
from, and point the chart at it:

```bash
docker tag aether:latest <your-registry>/aether:latest
docker push <your-registry>/aether:latest

helm install aether ./helm/aether \
  --set image.repository=<your-registry>/aether \
  --set image.tag=latest
```

The chart creates a `ClusterIP` service on port 5090, a persistent volume claim,
and cluster-wide RBAC; review [`helm/aether/values.yaml`](https://github.com/zyvorai/Aether/blob/main/helm/aether/values.yaml) first.

### Verify Helm Deployment

```bash
kubectl get pods -l app.kubernetes.io/instance=aether
kubectl port-forward svc/aether 5090:5090
# in another terminal
curl http://localhost:5090/health
```

---

## 🐚 Shell Completions

Enable tab completion for faster command entry. Aether supports five shells:

### Bash

```bash
# System-wide (requires root)
aether completions bash | sudo tee /etc/bash_completion.d/aether > /dev/null

# User-only
mkdir -p ~/.local/share/bash-completion/completions
aether completions bash > ~/.local/share/bash-completion/completions/aether

# Activate in current session
source <(aether completions bash)
```

### Zsh

```bash
# Create completions directory if needed
mkdir -p ~/.zsh/completion

# Generate completions
aether completions zsh > ~/.zsh/completion/_aether

# Add to .zshrc (if not already present)
echo 'fpath=(~/.zsh/completion $fpath)' >> ~/.zshrc
echo 'autoload -Uz compinit && compinit' >> ~/.zshrc

# Reload
source ~/.zshrc
```

### Fish

```bash
# Generate and install
aether completions fish > ~/.config/fish/completions/aether.fish

# Activate immediately
source ~/.config/fish/completions/aether.fish
```

### PowerShell

```powershell
# Generate completions
aether completions powershell > $HOME\.config\aether.ps1

# Add to PowerShell profile
echo '. $HOME\.config\aether.ps1' >> $PROFILE
```

### Elvish

```bash
aether completions elvish > ~/.elvish/lib/aether.elv
```

### Test Completions

After installing, test by typing:

```bash
aether <TAB><TAB>
```

You should see all available subcommands listed.

---

## 🧙 First-Time Setup Wizard

After installing aether, run the setup command in an empty project directory:

```bash
aether init
```

The wizard will:

1. **Detect available runtimes** -- scans for `podman`, `kubectl`, `virtctl` on your `$PATH`
2. **Create the state directory** -- `~/.aether/`
3. **Generate a sample workload** -- creates `workload.yaml` in the current directory, if there is none
4. **Show next steps**

### Manual Configuration

If you prefer to configure manually:

```bash
# Initialize configuration only
aether config --init

# View current configuration
aether config --show
```

### Configuration Location

| File | Purpose |
|------|---------|
| `~/.aether/config.yaml` | Global configuration |
| `~/.aether/state.json` | Workload state database |
| `~/.aether/audit.json` | Audit trail |
| `~/.aether/plugins/` | Plugin manifest directory |
| `~/.aether/secrets.json` | Encrypted secrets store |
| `~/.aether/health.json` | Health history records |

---

## ✅ Verify Installation

Run through this checklist to confirm everything is working:

```bash
# 1. Check the binary version
aether --version
# Expected: aether 0.5.0

# 2. Run the setup wizard
aether init

# 3. Validate the generated sample workload
aether validate
# Expected: Validation passed

# 4. View all available commands
aether help-all

# 5. Check runtime detection
aether recommend
# Shows AI-scored runtime recommendations for workload.yaml

# 6. Test JSON output mode
aether --output json list
# Expected: JSON array (empty if no workloads deployed)
```

### Verify Runtime Connectivity

```bash
# Podman
podman version
podman info

# Kubernetes
kubectl cluster-info
kubectl get nodes

# KubeVirt (if installed)
kubectl get kubevirt -n kubevirt
```

---

## 🔧 Troubleshooting

### "command not found: aether"

Ensure the binary is in your `$PATH`:

```bash
# Check where it was installed
which aether

# If using cargo install, add cargo bin to PATH
export PATH="$HOME/.cargo/bin:$PATH"
```

### "Permission denied" on Podman socket

```bash
# Enable the Podman socket for rootless access
systemctl --user enable --now podman.socket

# Verify
podman info
```

### Build fails with missing dependencies

```bash
# Install build essentials
sudo dnf install gcc openssl-devel pkg-config   # Fedora/RHEL
sudo apt install build-essential libssl-dev pkg-config  # Debian/Ubuntu
```

### Kubernetes connection refused

```bash
# Verify kubeconfig
echo $KUBECONFIG
kubectl cluster-info

# If using minikube
minikube start
```

---

## 🗑️ Uninstall

Delete your workloads first (`aether list`, then `aether delete <name>`; add
`--yes` before `delete` to skip the confirmation in scripts). Then remove the
binary and, if you no longer want the recorded state, the data directory:

```bash
sudo rm /usr/local/bin/aether      # or: cargo uninstall aether
rm -rf ~/.aether                   # workload state, history, audit trail and stored secrets

helm uninstall aether              # if you installed the chart
```

---

## 🔗 Next Steps

| Next | Link |
|------|------|
| Deploy your first workload | [Quick Start Guide](02-Quick-Start.md) |
| Detailed walkthrough tutorial | [Beginner Tutorial](../tutorials/01-beginner-deployment.md) |
| Explore all commands | `aether help-all` |
| Full documentation index | [Documentation Index](../documentation.md) |
| Documentation hub | [README](https://github.com/zyvorai/Aether/blob/main/docs/README.md) |
