# ADR 0004 — Status da Order e da ServiceOrder frente à nomenclatura do enunciado

- **Status:** aceito
- **Data:** 2026-12-18
- **Versão:** `2.5.1`

## Contexto

O enunciado descreve **uma linha de status** para a ordem de serviço: `Recebida → Em diagnóstico → Aguardando aprovação → Em execução → Finalizada → Entregue`. Mas um atendimento real de oficina não é linear: um mesmo veículo numa mesma visita pode gerar **mais de um orçamento** — o diagnóstico inicial e, depois da aprovação, um reparo extra descoberto no meio do serviço (o "autorizar reparos extras" do enunciado; ver `OpenAdditionalServiceOrderUseCase`).

Modelar isso como um único agregado com um único status obrigaria a escolher entre perder o histórico de cada orçamento ou inventar status compostos. Por isso o domínio tem **dois agregados** (ver [linguagem ubíqua](../ddd/linguagem-ubiqua.md)):

- **Order** (`OrderStatus`) — a **estadia**: a chegada do cliente/veículo à oficina. Uma por visita.
- **ServiceOrder** (`ServiceOrderStatus`) — **cada OS/orçamento** gerado dentro daquela estadia. Uma ou várias por Order.

A pergunta que este ADR responde: se o modelo tem dois status, **como a API entrega a nomenclatura única do enunciado** ao cliente e à oficina?

## Decisão

**Manter os dois agregados** e tratar os status do enunciado como um **read model calculado**, não como um campo gravado.

### Status gravados (fonte da verdade)

| Agregado | Enum | Valores |
|---|---|---|
| Order | `OrderStatus` | `RECEIVED` → `IN_PROGRESS` → `DELIVERED` |
| ServiceOrder | `ServiceOrderStatus` | `IN_DIAGNOSIS` → `AWAITING_APPROVAL` → (`REJECTED` \| `IN_EXECUTION` → `FINISHED`) |

### Status do enunciado (`ProgressStage`, calculado em `OrderProgress`)

`ProgressStage` é a tradução dos dois agregados para os rótulos do enunciado. É uma **função pura do domínio** (`domain/services/order-progress.ts`): a regra fica num lugar só e a apresentação apenas põe o rótulo. Mapeamento de cada status do enunciado:

| Status do enunciado | De onde sai | Regra (`OrderProgress`) |
|---|---|---|
| **Recebida** | ServiceOrder `IN_DIAGNOSIS` **sem mecânico** (ou Order sem nenhuma OS) | a OS já nasce em diagnóstico; "Recebida" é a OS que ainda espera um mecânico ser designado |
| **Em diagnóstico** | ServiceOrder `IN_DIAGNOSIS` **com mecânico** | há um mecânico designado trabalhando |
| **Aguardando aprovação** | ServiceOrder `AWAITING_APPROVAL` | orçamento gerado, esperando o cliente |
| **Em execução** | ServiceOrder `IN_EXECUTION` | orçamento aprovado |
| **Finalizada** | todas as ServiceOrder encerradas (`FINISHED`/`REJECTED`) | o veículo aguarda a retirada |
| **Entregue** | Order `DELIVERED` | vence tudo: só entrega quando todas as OS estão terminais |
| **(Rejeitada)** | ServiceOrder `REJECTED` | status extra, só por OS ("orçamento recusado") — não está na linha do enunciado |

Quando a Order tem **várias OS**, o andamento da Order é a **fase mais urgente** entre elas (`ORDER_PRIORITY`: Aguardando aprovação > Em execução > Em diagnóstico > Recebida): o cliente vê primeiro o que depende dele. `Entregue` vence tudo; sem nenhuma OS, `Recebida`.

## Verificação (itens do checklist)

### Consulta de andamento responde nessa nomenclatura

Sim. `GET /orders/:id` (`FindOrderByIdUseCase`) e `GET /me/orders/:id` (`FindMyOrderUseCase`) passam pelo `OrderProgress.ofOrder`, e a resposta carrega o `ProgressStage` — os próprios rótulos do enunciado, não os status internos. O cliente nunca vê `IN_PROGRESS` nem a distinção entre os dois agregados.

### Listagem da fila (`GET /service-orders/queue`)

O enunciado pede a ordem **Em Execução > Aguardando Aprovação > Diagnóstico > Recebida**, mais antigas primeiro, sem finalizadas nem entregues. A fila (`findQueue`) ordena por:

```sql
ORDER BY array_position(SERVICE_ORDER_QUEUE_PRIORITY, so.status), o.received_at, so.id
```

com `SERVICE_ORDER_QUEUE_PRIORITY = [IN_EXECUTION, AWAITING_APPROVAL, IN_DIAGNOSIS]` e `WHERE status IN (…)`:

- **Prioridade** ✅ Em execução → Aguardando aprovação → Diagnóstico. É o **inverso** do `ORDER_PRIORITY` do andamento: a fila é a visão da **oficina** ("o que fazer primeiro" — a OS aprovada vem na frente porque o cliente já disse "sim"); o andamento é a visão do **cliente** (primeiro o que depende dele).
- **Mais antigas primeiro** ✅ `o.received_at` (chegada da Order) como critério secundário; `so.id` desempata de forma estável.
- **Sem finalizadas nem entregues** ✅ `FINISHED` e `REJECTED` ficam fora do `WHERE`; uma Order `DELIVERED` só existe com todas as OS terminais (`FINISHED`/`REJECTED`, ver `Order.deliver`), logo também não aparece.
- **Diagnóstico vs Recebida** — colapsados no mesmo bucket `IN_DIAGNOSIS` (são o mesmo status gravado; a distinção é só do read model, pelo mecânico designado). Para o **mecânico**, a fila é escopada ao `assigneeId` dele, então "Recebida" (sem mecânico) nem aparece; para o **ADMIN** (visão da oficina), ambos entram ordenados pela chegada, não por designado-primeiro. Se a sub-ordem estrita "Diagnóstico antes de Recebida" passar a importar, basta um critério secundário `assignee_id IS NULL` no `ORDER BY` — hoje é uma simplificação consciente.

## Consequências

**Positivas**
- O modelo acompanha o negócio: uma estadia com vários orçamentos, cada um com seu ciclo e histórico.
- A nomenclatura do enunciado é entregue sem vazar o modelo interno; a regra de tradução mora num só lugar (`OrderProgress`), testada em unidade.
- Fila (oficina) e andamento (cliente) usam prioridades opostas de propósito, cada uma servindo a quem olha.

**Negativas / limites**
- Há três vocabulários (`OrderStatus`, `ServiceOrderStatus`, `ProgressStage`); quem lê o código precisa saber que só o `ProgressStage` é público. Este ADR e a linguagem ubíqua são a referência.
- A fila não distingue "Diagnóstico" de "Recebida" na sub-ordem (ver acima) — aceito enquanto não houver requisito explícito.
