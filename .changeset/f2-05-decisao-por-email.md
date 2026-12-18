---
"tech-challenge-api": minor
---

Melhoria: o e-mail do orçamento agora traz links assinados de aprovar e recusar. Ao concluir o diagnóstico, cada decisão vira um token próprio embutido no link (`/quote-decisions?token=...`), permitindo que o cliente responda direto pelo e-mail, sem login (fecha #65, sobre a decisão externa do #64).
