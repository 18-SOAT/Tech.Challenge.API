import { Elysia } from 'elysia';
import {
  ApiError,
  Envelope,
  ok,
} from '../../../../../shared/presentation/http/envelope.js';
import type { DecideQuoteByLinkUseCase } from '../../../application/use-cases/decide-quote-by-link.use-case.js';
import { QuoteDecisionRequestSchema } from '../../dtos/quote-decision.dto.js';
import {
  ServiceOrderResponseDto,
  ServiceOrderResponseSchema,
} from '../../dtos/service-order.response.dto.js';

// Rota PÚBLICA (sem Bearer): a autorização é o próprio token do link. É POST, não GET,
// de propósito — um GET que muda estado seria pré-carregado por clientes de e-mail e
// antivírus, aprovando/recusando o orçamento sozinho.
export const decideQuoteByLinkHandler = (
  decideQuoteByLink: DecideQuoteByLinkUseCase,
) =>
  new Elysia().post(
    '/',
    async ({ body }) =>
      ok(
        ServiceOrderResponseDto.fromEntity(
          await decideQuoteByLink.execute({ token: body.token }),
        ),
      ),
    {
      body: QuoteDecisionRequestSchema,
      response: {
        200: Envelope(ServiceOrderResponseSchema),
        400: ApiError,
        404: ApiError,
        409: ApiError,
      },
      detail: {
        summary: 'Decide o orçamento pelo link do e-mail',
        description:
          'Aprova ou recusa o orçamento a partir do token assinado recebido por e-mail, sem o JWT do cliente — a decisão vem embutida no token. O link vale uma vez: depois de decidido, o reuso cai em 409. 400: token inválido, expirado ou malformado. 404: OS não encontrada. 409: orçamento já decidido ou estoque insuficiente.',
      },
    },
  );
