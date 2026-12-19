import { jwtVerify, SignJWT } from 'jose';
import type {
  QuoteDecisionPayload,
  QuoteDecisionTokenService,
} from '../../domain/ports/quote-decision-token.port.js';

export interface JoseQuoteDecisionTokenServiceConfig {
  secret: string;
  // Validade curta: o link trafega por e-mail. Formato do jose: '15m', '1h'.
  expiresIn: string;
}

export class JoseQuoteDecisionTokenService
  implements QuoteDecisionTokenService
{
  private static readonly ALGORITHM = 'HS256';
  static readonly AUDIENCE = 'quote-decision';
  private readonly key: Uint8Array;

  constructor(private readonly config: JoseQuoteDecisionTokenServiceConfig) {
    this.key = new TextEncoder().encode(config.secret);
  }

  sign(payload: QuoteDecisionPayload): Promise<string> {
    return new SignJWT({ decision: payload.decision })
      .setProtectedHeader({ alg: JoseQuoteDecisionTokenService.ALGORITHM })
      .setSubject(payload.serviceOrderId)
      .setAudience(JoseQuoteDecisionTokenService.AUDIENCE)
      .setIssuedAt()
      .setExpirationTime(this.config.expiresIn)
      .sign(this.key);
  }

  async verify(token: string): Promise<QuoteDecisionPayload> {
    const { payload } = await jwtVerify(token, this.key, {
      algorithms: [JoseQuoteDecisionTokenService.ALGORITHM],
      audience: JoseQuoteDecisionTokenService.AUDIENCE,
    });

    if (
      typeof payload.sub !== 'string' ||
      (payload.decision !== 'approve' && payload.decision !== 'reject')
    ) {
      throw new Error('Token de decisão de orçamento com formato inválido.');
    }
    return { serviceOrderId: payload.sub, decision: payload.decision };
  }
}
