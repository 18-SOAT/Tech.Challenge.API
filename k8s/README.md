# Manifestos Kubernetes

Deploy da API no Kubernetes. Os arquivos têm prefixo numérico = ordem de `kubectl apply`.

| Arquivo | O quê |
|---|---|
| `00-namespace.yaml` | namespace `tech-challenge` |
| `10-configmap.yaml` | configuração não sensível da API |
| `11-secret.yaml` | `DATABASE_URL`, `JWT_SECRET` (⚠️ placeholders de dev) |
| `20-postgres.yaml` | **dev-only** Postgres in-cluster |
| `21-mailpit.yaml` | **dev-only** SMTP de demonstração |
| `30-migrate-job.yaml` | Job de migração (`prisma:deploy && db:seed`) |
| `40-deployment.yaml` | Deployment da API (probes + requests/limits) |
| `41-service.yaml` | Service ClusterIP (80 → 3000) |
| `50-hpa.yaml` | HPA por CPU e memória |

Os arquivos `20`/`21` (Postgres e Mailpit) existem **só para testar localmente**. Em
produção, o banco é gerenciado (RDS, provisionado no #69) e o SMTP é um provedor real —
nesses casos, não aplique esses dois e ajuste o `DATABASE_URL`/`SMTP_*` do Secret/ConfigMap.

## Testar no kind (ponta a ponta)

Pré-requisitos: Docker, `kind`, `kubectl`, `helm` (ver `TODO-fase2-ferramentas.md`).

```bash
# 1) Cluster local
kind create cluster --name oficina

# 2) Imagens: runtime (API) e migrate (CLI do Prisma), e carregá-las no cluster
#    (o kind não puxa de registry; por isso imagePullPolicy: IfNotPresent nos manifestos)
docker build --target runtime -t tech-challenge-api:local .
docker build --target migrate -t tech-challenge-migrate:local .
kind load docker-image tech-challenge-api:local tech-challenge-migrate:local --name oficina

# 3) metrics-server (o HPA precisa; --kubelet-insecure-tls é necessário no kind)
helm repo add metrics-server https://kubernetes-sigs.github.io/metrics-server/
helm upgrade --install metrics-server metrics-server/metrics-server \
  -n kube-system --set args="{--kubelet-insecure-tls}"

# 4) Base: namespace, config, secret, dependências dev
kubectl apply -f k8s/00-namespace.yaml
kubectl apply -f k8s/10-configmap.yaml -f k8s/11-secret.yaml
kubectl apply -f k8s/20-postgres.yaml -f k8s/21-mailpit.yaml
kubectl -n tech-challenge rollout status deploy/postgres

# 5) Migração (roda e encerra), depois a API
kubectl apply -f k8s/30-migrate-job.yaml
kubectl -n tech-challenge wait --for=condition=complete job/migrate --timeout=180s
kubectl apply -f k8s/40-deployment.yaml -f k8s/41-service.yaml -f k8s/50-hpa.yaml
kubectl -n tech-challenge rollout status deploy/api

# 6) Acessar e conferir
kubectl -n tech-challenge port-forward svc/api 3000:80 &
curl -s localhost:3000/health/live   # liveness: {"data":{"status":"ok"},...}
curl -s localhost:3000/health        # readiness: inclui database: up

# 7) HPA lendo métricas (pode levar ~1 min pro metrics-server popular)
kubectl -n tech-challenge get hpa api -w   # TARGETS deve sair de <unknown> para %

# Teardown
kind delete cluster --name oficina
```

> Atalho: aplicar tudo de uma vez é possível com `kubectl apply -f k8s/`, mas o Job de
> migração pode correr antes do Postgres ficar pronto — o `initContainer wait-for-postgres`
> e o `backoffLimit` cobrem isso. Para um fluxo determinístico, siga a ordem acima.
