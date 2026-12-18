import { beforeEach, describe, expect, it } from 'bun:test';
import { FakeQuoteDecisionTokenService } from '../../../../../test/fakes/fake-quote-decision-token-service.js';
import {
  CUSTOMER_DOCUMENT,
  makeServiceOrderWorld,
  VEHICLE_PLATE,
} from '../../../../../test/fakes/service-order-fixtures.js';
import { AuthErrorCode } from '../../../auth/domain/errors/auth.error.js';
import { EmployeeRole } from '../../../employee/domain/enums/employee-role.enum.js';
import { OrderStatus } from '../../domain/enums/order-status.enum.js';
import { ServiceOrderStatus } from '../../domain/enums/service-order-status.enum.js';
import { ServiceOrderErrorCode } from '../../domain/errors/service-order.error.js';
import { ApproveQuoteUseCase } from './approve-quote.use-case.js';
import { DecideQuoteByLinkUseCase } from './decide-quote-by-link.use-case.js';
import { OpenOrderUseCase } from './open-order.use-case.js';
import { RejectQuoteUseCase } from './reject-quote.use-case.js';

const codeOf = (code: string) => expect.objectContaining({ code });

describe('DecideQuoteByLinkUseCase', () => {
  let world: ReturnType<typeof makeServiceOrderWorld>;
  let tokens: FakeQuoteDecisionTokenService;
  let useCase: DecideQuoteByLinkUseCase;
  let serviceOrderId: string;
  let orderId: string;

  const stored = () =>
    world.serviceOrders.items.find((item) => item.idValue === serviceOrderId);
  const storedOrder = () =>
    world.orders.items.find((order) => order.idValue === orderId);

  // Mesmo cenário do spec de decisão: Ordem aberta com 1 serviço + 2 filtros, OS em
  // AWAITING_APPROVAL (orçamento gerado).
  beforeEach(async () => {
    world = makeServiceOrderWorld();
    tokens = new FakeQuoteDecisionTokenService();
    useCase = new DecideQuoteByLinkUseCase(
      tokens,
      new ApproveQuoteUseCase(
        world.serviceOrders,
        world.orders,
        world.products,
        world.approval,
      ),
      new RejectQuoteUseCase(world.serviceOrders, world.orders, world.approval),
      world.serviceOrders,
      world.orders,
    );

    const { order, serviceOrder } = await new OpenOrderUseCase(
      world.customers,
      world.vehicles,
      world.services,
      world.products,
      world.orders,
      world.orderOpening,
    ).execute({
      document: CUSTOMER_DOCUMENT,
      plate: VEHICLE_PLATE,
      openedById: 'admin-1',
      services: [{ serviceId: 'service-1', quantity: 1 }],
    });
    serviceOrder.assign({ id: 'mechanic-1', role: EmployeeRole.MECHANIC });
    const filter = await world.products.findById('product-1');
    if (filter) serviceOrder.addProduct(filter, 2);
    serviceOrder.completeDiagnosis('mechanic-1');
    await world.serviceOrders.save(serviceOrder);
    serviceOrderId = serviceOrder.idValue;
    orderId = order.idValue;
  });

  const link = (decision: 'approve' | 'reject') =>
    tokens.sign({ serviceOrderId, decision });

  it('aprova pelo link: estoque baixado e Ordem em andamento, sem JWT do cliente', async () => {
    const decided = await useCase.execute({ token: await link('approve') });

    expect(decided.statusValue).toBe(ServiceOrderStatus.IN_EXECUTION);
    expect(stored()?.statusValue).toBe(ServiceOrderStatus.IN_EXECUTION);
    // O link representa o cliente: autoria do histórico fica nula (como a aprovação dele).
    expect(stored()?.historyValue.at(-1)?.changedByIdValue).toBeNull();
    expect(world.products.items[0]?.stockQuantityValue).toBe(8);
    expect(storedOrder()?.statusValue).toBe(OrderStatus.IN_PROGRESS);
  });

  it('recusa pelo link: OS encerrada, sem baixa', async () => {
    const decided = await useCase.execute({ token: await link('reject') });

    expect(decided.statusValue).toBe(ServiceOrderStatus.REJECTED);
    expect(world.products.items[0]?.stockQuantityValue).toBe(10);
    expect(storedOrder()?.statusValue).toBe(OrderStatus.RECEIVED);
  });

  it('token inválido: 400 (link inválido) e nada muda', async () => {
    await expect(
      useCase.execute({ token: 'nao-e-um-token-valido' }),
    ).rejects.toThrow(codeOf(AuthErrorCode.ACCESS_LINK_INVALID));
    expect(stored()?.statusValue).toBe(ServiceOrderStatus.AWAITING_APPROVAL);
  });

  it('token expirado: 400 (link inválido) e nada muda', async () => {
    const token = await link('approve');
    tokens.expired = true;
    await expect(useCase.execute({ token })).rejects.toThrow(
      codeOf(AuthErrorCode.ACCESS_LINK_INVALID),
    );
    expect(stored()?.statusValue).toBe(ServiceOrderStatus.AWAITING_APPROVAL);
  });

  it('uso único: decidir de novo com o mesmo link cai em 409 (já decidido)', async () => {
    const token = await link('approve');
    await useCase.execute({ token });

    await expect(useCase.execute({ token })).rejects.toThrow(
      codeOf(ServiceOrderErrorCode.NOT_AWAITING_APPROVAL),
    );
    // E o link oposto também: a OS já saiu de AWAITING_APPROVAL.
    await expect(
      useCase.execute({ token: await link('reject') }),
    ).rejects.toThrow(codeOf(ServiceOrderErrorCode.NOT_AWAITING_APPROVAL));
  });

  it('OS do token não existe: 404', async () => {
    const token = await tokens.sign({
      serviceOrderId: 'missing',
      decision: 'approve',
    });
    await expect(useCase.execute({ token })).rejects.toThrow(
      codeOf(ServiceOrderErrorCode.NOT_FOUND),
    );
  });
});
