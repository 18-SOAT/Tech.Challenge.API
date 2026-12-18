---
---

Infra: adiciona os manifestos Kubernetes em `/k8s` — Deployment da API (startup/liveness em `/health/live`, readiness em `/health`, requests/limits), Service, ConfigMap e Secret, Job de migração (`prisma:deploy && db:seed`) e HPA por CPU e memória. Postgres e Mailpit in-cluster entram como dev-only para o teste no kind; produção usa o banco gerenciado do #69. Testado ponta a ponta no kind (#68).
