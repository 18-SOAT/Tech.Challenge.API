---
"tech-challenge-api": minor
---

Melhoria: prontidão para Kubernetes. O servidor passa a encerrar graciosamente no SIGTERM/SIGINT (para de aceitar conexões, drena as requisições em voo e fecha o Prisma antes de sair), evitando requisições cortadas e e-mails perdidos no rollout/scale-down. Adiciona o endpoint público `GET /health/live` (liveness, sem tocar no banco), separado do `GET /health` (readiness, que checa o banco) — para mapear nas probes do K8s (fecha #67).
