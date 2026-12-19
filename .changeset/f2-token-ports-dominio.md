---
"tech-challenge-api": patch
---

Ajuste: move os ports de token (`token-service.port`, `access-link-token.port`, `quote-decision-token.port`) de `shared/infrastructure/jwt/` para `shared/domain/ports/`, deixando as implementações `jose-*` na infraestrutura. Alinha com a convenção do projeto (ports vivem no domínio) e zera as importações de `application → infrastructure`. Sem mudança de comportamento (#78).
