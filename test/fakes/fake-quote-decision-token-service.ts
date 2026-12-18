import type {
  QuoteDecisionPayload,
  QuoteDecisionTokenService,
} from '../../src/shared/infrastructure/jwt/quote-decision-token.port.js';

// "Token" = payload em JSON base64, sem assinatura (mesma ideia do FakeTokenService).
// `expired = true` simula o link vencido: verify passa a lançar.
export class FakeQuoteDecisionTokenService
  implements QuoteDecisionTokenService
{
  expired = false;

  async sign(payload: QuoteDecisionPayload): Promise<string> {
    return `decision.${Buffer.from(JSON.stringify(payload)).toString('base64url')}`;
  }

  async verify(token: string): Promise<QuoteDecisionPayload> {
    const [prefix, body] = token.split('.');
    if (prefix !== 'decision' || !body || this.expired) {
      throw new Error('invalid quote decision token');
    }
    return JSON.parse(Buffer.from(body, 'base64url').toString());
  }
}
