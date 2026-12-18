import { describe, expect, it } from 'bun:test';
import { SignJWT } from 'jose';
import { JoseAccessLinkTokenService } from './jose-access-link-token.service.js';
import { JoseQuoteDecisionTokenService } from './jose-quote-decision-token.service.js';

// Usa o jose real: o que importa aqui é a separação de audiência e o formato.
describe('JoseQuoteDecisionTokenService', () => {
  const secret = 'test-secret';
  const service = new JoseQuoteDecisionTokenService({
    secret,
    expiresIn: '15m',
  });
  const key = new TextEncoder().encode(secret);

  it('ida e volta de uma aprovação', async () => {
    const token = await service.sign({
      serviceOrderId: 'so-1',
      decision: 'approve',
    });
    await expect(service.verify(token)).resolves.toStrictEqual({
      serviceOrderId: 'so-1',
      decision: 'approve',
    });
  });

  it('ida e volta de uma recusa', async () => {
    const token = await service.sign({
      serviceOrderId: 'so-1',
      decision: 'reject',
    });
    await expect(service.verify(token)).resolves.toStrictEqual({
      serviceOrderId: 'so-1',
      decision: 'reject',
    });
  });

  it('rejeita link expirado', async () => {
    const expired = await new JoseQuoteDecisionTokenService({
      secret,
      expiresIn: '-1s',
    }).sign({ serviceOrderId: 'so-1', decision: 'approve' });
    await expect(service.verify(expired)).rejects.toThrow();
  });

  it('rejeita decisão fora do conjunto approve/reject', async () => {
    const bogus = await new SignJWT({ decision: 'maybe' })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject('so-1')
      .setAudience(JoseQuoteDecisionTokenService.AUDIENCE)
      .setIssuedAt()
      .setExpirationTime('15m')
      .sign(key);
    await expect(service.verify(bogus)).rejects.toThrow();
  });

  it('link de senha não vale como decisão (audiência diferente)', async () => {
    const passwordLink = await new JoseAccessLinkTokenService({
      secret,
      expiresIn: '15m',
    }).sign({ kind: 'first-access', customerId: 'customer-1' });
    await expect(service.verify(passwordLink)).rejects.toThrow();
  });
});
