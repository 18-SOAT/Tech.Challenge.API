import { t } from 'elysia';

// O corpo carrega só o token do link: a OS e a decisão (aprovar/recusar) vêm
// assinadas dentro dele, não do cliente.
export const QuoteDecisionRequestSchema = t.Object(
  {
    token: t.String({
      minLength: 1,
      error: 'Informe o token do link de decisão.',
      description: 'Token assinado recebido no e-mail do orçamento',
    }),
  },
  { additionalProperties: false },
);
