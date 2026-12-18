// Payload do link de DECISÃO do orçamento, enviado por e-mail ao cliente. Carrega a
// OS e a decisão embutida: um link aprova, outro recusa. Só identificadores internos
// e a decisão — nunca CPF/CNPJ, e-mail ou valores.
export type QuoteDecisionPayload = {
  serviceOrderId: string;
  decision: 'approve' | 'reject';
};

// Separado do TokenService de sessão e do AccessLinkTokenService de senha: cada um
// assina com sua audiência (`aud`), então um link de decisão nunca vale como Bearer
// nem como link de senha, e vice-versa.
export interface QuoteDecisionTokenService {
  sign(payload: QuoteDecisionPayload): Promise<string>;
  // Lança se o token for inválido, expirado ou de outra finalidade.
  verify(token: string): Promise<QuoteDecisionPayload>;
}
