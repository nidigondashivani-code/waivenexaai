# Cloud portability

The platform makes no cloud-specific assumptions in code or in the Kubernetes base:

- **Storage**: PVCs leave `storageClassName` empty and use the cluster default. `model-store` and
  `storage` need ReadWriteMany for multiple replicas.
- **Ingress**: a standard `networking.k8s.io/v1` Ingress whose class is chosen by an overlay or cloud
  component.
- **Secrets**: External Secrets Operator in front of any secret manager.
- **Backups**: rclone remotes, configured by environment variables.
- **Images**: any OCI registry, selected by `IMAGE_REGISTRY`.

Moving clouds means choosing a component and changing values, not code.

| Concern | AWS | Azure | Google Cloud | DigitalOcean | Self-hosted |
|---|---|---|---|---|---|
| Kubernetes | EKS | AKS | GKE | DOKS | k3s / RKE2 / kubeadm |
| Ingress / LB | AWS Load Balancer Controller (`components/cloud/aws`) or ingress-nginx + NLB | App Gateway for Containers / ingress-nginx (`components/cloud/azure`) | GCE ingress (`components/cloud/gcp`) | DO LB + ingress-nginx (`components/cloud/digitalocean`) | ingress-nginx / Traefik + MetalLB |
| TLS certificates | ACM or cert-manager | Key Vault certs or cert-manager | Google-managed or cert-manager | cert-manager | cert-manager |
| RWX storage (models, uploads) | EFS CSI | Azure Files | Filestore | NFS / Longhorn | NFS, Longhorn, Ceph |
| RWO storage (Postgres/Redis) | EBS gp3 | Managed Disk | PD-SSD | Block Storage | local-path, Longhorn, Ceph RBD |
| PostgreSQL (prod) | RDS / Aurora PostgreSQL + pgvector | Azure Database for PostgreSQL Flexible + pgvector | Cloud SQL / AlloyDB + pgvector | DO Managed PostgreSQL | in-cluster StatefulSet |
| Redis (prod) | ElastiCache | Azure Cache for Redis | Memorystore | DO Managed Redis/Valkey | in-cluster StatefulSet |
| Secrets | Secrets Manager + IRSA | Key Vault + Workload Identity | Secret Manager + Workload Identity | Vault / 1Password / Doppler | Vault |
| Registry | ECR | ACR | Artifact Registry | DOCR | Harbor |
| Backups (`BACKUP_REMOTE`) | `s3:` | `azureblob:` | `gcs:` | `s3:` (Spaces) | `sftp:`, MinIO `s3:` |
| GPU for Ollama | g5/g6 node group + `components/gpu` | NC/ND node pool | L4/A100 node pool | GPU Droplets | NVIDIA operator |
| Logs/metrics at scale | Loki on S3, AMP optional | Loki on Blob, Azure Monitor optional | Loki on GCS, GMP optional | Loki on Spaces | Loki on MinIO |

## Moving to managed data services

1. Create the managed PostgreSQL (enable the `vector` extension) and Redis in the same VPC/VNet.
2. Put the connection URLs into the secret manager (`DATABASE_URL`, `DIRECT_URL`, `REDIS_URL`; TLS with
   `sslmode=require` / `rediss://`). For a private CA, mount it and set `DATABASE_SSL_CA`.
3. Enable `components/managed-data` in the overlay. It removes the in-cluster StatefulSets and their
   backups, and allows egress to the database/Redis CIDR.
4. Restore the latest `postgres` backup into the managed instance (or use the provider's migration
   service), then deploy.

## Docker Compose on a VM

Any VM with Docker works: EC2, Azure VM, Compute Engine, a Droplet or bare metal. Use
`env/staging.env` / `env/production.env` with `compose.tls.yaml`. Optionally add `compose.gpu.yaml`.
Point `BACKUP_REMOTE` at the provider's object storage. The CD pipeline deploys over SSH
(`DOCKER_HOST=ssh://…`).
