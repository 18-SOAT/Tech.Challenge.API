import type { UseCase } from '../../../../shared/application/use-case.interface.js';
import type { QuoteDecisionTokenService } from '../../../../shared/infrastructure/jwt/quote-decision-token.port.js';
import { AuthError } from '../../../auth/domain/errors/auth.error.js';
import type { ServiceOrder } from '../../domain/entities/service-order.entity.js';
import { OrderError } from '../../domain/errors/order.error.js';
import { ServiceOrderError } from '../../domain/errors/service-order.error.js';
import type { OrderRepository } from '../../domain/repositories/order.repository.js';
import type { ServiceOrderRepository } from '../../domain/repositories/service-order.repository.js';
import type { ApproveQuoteUseCase } from './approve-quote.use-case.js';
import type { RejectQuoteUseCase } from './reject-quote.use-case.js';

export interface DecideQuoteByLinkInput {
  token: string;
}

// "Decidir o orçamento pelo link do e-mail", sem o JWT do cliente: o token assinado
// prova a autorização (foi enviado ao dono da Ordem) e carrega a decisão. Aqui só
// traduzimos token → quem decide e qual decisão, e delegamos a REGRA aos use cases de
// aprovar/recusar — nada de duplicar baixa de estoque ou transição de status.
//
// Uso único é por estado: depois da 1ª decisão a OS sai de AWAITING_APPROVAL, então
// reusar o link (ou clicar o link oposto) cai no 409 "orçamento já decidido".
export class DecideQuoteByLinkUseCase
  implements UseCase<DecideQuoteByLinkInput, ServiceOrder>
{
  constructor(
    private readonly quoteDecisionTokens: QuoteDecisionTokenService,
    private readonly approveQuote: ApproveQuoteUseCase,
    private readonly rejectQuote: RejectQuoteUseCase,
    private readonly serviceOrderRepository: ServiceOrderRepository,
    private readonly orderRepository: OrderRepository,
  ) {}

  async execute(input: DecideQuoteByLinkInput): Promise<ServiceOrder> {
    // Qualquer falha do token (assinatura, validade, audiência, formato) vira o mesmo
    // erro: o motivo exato não é exposto.
    let serviceOrderId: string;
    let decision: 'approve' | 'reject';
    try {
      ({ serviceOrderId, decision } = await this.quoteDecisionTokens.verify(
        input.token,
      ));
    } catch {
      throw AuthError.accessLinkInvalid();
    }

    // O decisor é o dono da Ordem: o token foi enviado a ele. A Ordem é quem sabe
    // quem é o cliente, então a carregamos para montar o decisor.
    const serviceOrder =
      await this.serviceOrderRepository.findById(serviceOrderId);
    if (!serviceOrder) throw ServiceOrderError.notFound();
    const order = await this.orderRepository.findById(
      serviceOrder.orderIdValue,
    );
    if (!order) throw OrderError.notFound();

    const decider = { customerId: order.customerIdValue };
    return decision === 'approve'
      ? this.approveQuote.execute({ serviceOrderId, decider })
      : this.rejectQuote.execute({ serviceOrderId, decider });
  }
}
