import type { UseCase } from '../../../../shared/application/use-case.interface.js';
import type { QuoteDecisionTokenService } from '../../../../shared/infrastructure/jwt/quote-decision-token.port.js';
import type { CustomerRepository } from '../../../customer/domain/repositories/customer.repository.js';
import type { ProductRepository } from '../../../inventory/domain/repositories/product.repository.js';
import type { ServiceRepository } from '../../../inventory/domain/repositories/service.repository.js';
import type {
  ServiceOrder,
  ServiceOrderActor,
} from '../../domain/entities/service-order.entity.js';
import { ServiceOrderError } from '../../domain/errors/service-order.error.js';
import type { ServiceOrderMailer } from '../../domain/ports/service-order.mailer.js';
import type { OrderRepository } from '../../domain/repositories/order.repository.js';
import type { ServiceOrderRepository } from '../../domain/repositories/service-order.repository.js';
import { buildQuoteLines } from './quote-lines.js';

export interface CompleteDiagnosisInput {
  serviceOrderId: string;
  actor: ServiceOrderActor;
}

// "Concluir diagnóstico" → "Orçamento gerado" (Aguardando aprovação) ⟶ "Orçamento
// enviado para aprovação" por e-mail ao cliente.
export class CompleteDiagnosisUseCase
  implements UseCase<CompleteDiagnosisInput, ServiceOrder>
{
  constructor(
    private readonly serviceOrderRepository: ServiceOrderRepository,
    private readonly orderRepository: OrderRepository,
    private readonly customerRepository: CustomerRepository,
    private readonly serviceRepository: ServiceRepository,
    private readonly productRepository: ProductRepository,
    private readonly mailer: ServiceOrderMailer,
    private readonly quoteDecisionTokens: QuoteDecisionTokenService,
  ) {}

  async execute(input: CompleteDiagnosisInput): Promise<ServiceOrder> {
    const serviceOrder = await this.serviceOrderRepository.findById(
      input.serviceOrderId,
    );
    if (!serviceOrder) throw ServiceOrderError.notFound();
    serviceOrder.assertCanBeWorkedBy(input.actor);

    serviceOrder.completeDiagnosis(input.actor.employeeId);
    await this.serviceOrderRepository.save(serviceOrder);

    // Depois do commit e fire-and-forget: SMTP fora do ar não desfaz o orçamento.
    // O cliente também acompanha a OS pela API (#13).
    void this.sendQuote(serviceOrder).catch((error) =>
      console.error('[CompleteDiagnosis] falha ao enviar orçamento', error),
    );
    return serviceOrder;
  }

  private async sendQuote(serviceOrder: ServiceOrder): Promise<void> {
    const order = await this.orderRepository.findById(
      serviceOrder.orderIdValue,
    );
    if (!order) return;
    const customer = await this.customerRepository.findById(
      order.customerIdValue,
    );
    if (!customer) return;

    const lines = await buildQuoteLines(
      serviceOrder,
      this.serviceRepository,
      this.productRepository,
    );

    // Um token por decisão: o link de aprovar e o de recusar carregam a decisão
    // embutida. Uso único é por estado (ver DecideQuoteByLinkUseCase).
    const [approveToken, rejectToken] = await Promise.all([
      this.quoteDecisionTokens.sign({
        serviceOrderId: serviceOrder.idValue,
        decision: 'approve',
      }),
      this.quoteDecisionTokens.sign({
        serviceOrderId: serviceOrder.idValue,
        decision: 'reject',
      }),
    ]);

    await this.mailer.sendQuote({
      to: customer.emailValue,
      customerName: customer.nameValue,
      orderNumber: order.numberValue ?? 0,
      serviceOrderId: serviceOrder.idValue,
      lines,
      total: serviceOrder.total,
      approveToken,
      rejectToken,
    });
  }
}
