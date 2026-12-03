---
hero:
  eyebrow: REFERENCE
  title: Workload Templates Guide
  tone: rust
---

The files in `templates/` are `aether/v1` Workload specs to copy and edit. They
are checked by the test suite, so each one parses and validates as shipped.

| File | Workload | Preferred runtime | Includes |
|---|---|---|---|
| `web-app.yaml` | Web service | Kubernetes | health probes, 50Gi volume, ingress with TLS, autoscaling 2-10 |
| `database.yaml` | PostgreSQL, single instance | Kubernetes | 500Gi volume, `pg_isready` probes |
| `redis-cache.yaml` | Redis, single instance | Kubernetes | 100Gi volume, `redis-cli ping` probes |
| `batch-job.yaml` | Scheduled job | Kubernetes (CronJob) | daily schedule, retries |
| `ml-training.yaml` | GPU training | KubeVirt | 4 NVIDIA GPUs, shared 1Ti volume |
| `microservice.yaml` | Stateless service | Kubernetes | HTTP and gRPC ports, probes, autoscaling 3-20 |

## Use a template

```bash
cp templates/web-app.yaml my-app.yaml
# edit metadata.name, build.registry, build.tag, ingress.host and requirements
aether -s my-app.yaml validate
aether -s my-app.yaml lint
aether -s my-app.yaml portability   # what each runtime honours or ignores
aether -s my-app.yaml run
```

## Before you deploy

- **Image.** Aether builds from `build.context` and `build.dockerfile` and names
  the image `<build.registry>/<metadata.name>:<build.tag>`. For PostgreSQL or
  Redis, put a `Dockerfile` with `FROM postgres:16-alpine` or `FROM redis:7-alpine`
  next to the spec. For Kubernetes, set `build.push: true` and a registry the
  cluster can pull from.
- **Secrets.** `config.envFrom` names a Secret that the template does not create.
  Create it in the cluster first, for example:

  ```bash
  kubectl create secret generic postgres-credentials \
    --from-literal=POSTGRES_USER=postgres \
    --from-literal=POSTGRES_PASSWORD='choose-a-password'
  ```

  The names are `db-credentials` (web-app, batch-job), `postgres-credentials`,
  `redis-credentials`, `ml-secrets` and `payment-secrets`.
- **Storage classes.** `fast-ssd` and `fast-nvme` are placeholders. Use a
  StorageClass your cluster has.
- **Runtimes differ.** Podman ignores ingress and scaling, and KubeVirt ignores
  health probes. Run `aether portability`.

## Generate a spec instead

`aether template --list` shows the built-in generators:

```bash
aether template web-app --workload-name my-app --registry ghcr.io/my-org -o workload.yaml
```

Every field is described in the [Workload schema](SCHEMA.md).
