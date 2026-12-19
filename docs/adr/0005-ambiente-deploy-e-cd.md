# ADR 0005 — Ambiente de deploy (kind local, AWS Learner Lab) e modelo de CD

- **Status:** aceito
- **Data:** 2026-12-18
- **Versão:** `2.5.1`

## Contexto

A Fase 2 exige empacotar a API em contêiner, descrevê-la em manifestos Kubernetes com escalonamento automático (HPA) e demonstrar o deploy. O enunciado aceita cluster **local ou cloud**. Precisamos decidir onde o cluster roda, como a infraestrutura é descrita (IaC — #69) e qual é o modelo de entrega contínua (CD — #70), levando em conta o único ambiente de nuvem disponível para a turma: o **AWS Academy Learner Lab**, que tem restrições fortes.

As restrições do Learner Lab foram **confirmadas ao vivo em 2026-12-18** (não só pelo guia), com o `aws` autenticado pelas credenciais temporárias da sessão:

- **EKS é liberado.** Existem duas roles **pré-criadas** cujo nome contém `LabEksClusterRole` (cluster) e `LabEksNodeRole` (nós). O IAM do Lab **não permite criar roles** arbitrárias (só service-linked), então a IaC precisa **referenciar** essas roles, nunca criá-las — o que inviabiliza o fluxo padrão do `eksctl`.
- **ECR, RDS (PostgreSQL), ELB, Fargate e Auto Scaling** estão disponíveis (todos assumindo a `LabRole`).
- **Região** limitada a `us-east-1`/`us-west-2`; EC2 só até `large`, no máximo 9 instâncias / 32 vCPU.
- **Orçamento de US$ 50 não-renovável**, sessão de **4 h**, e as **credenciais mudam a cada sessão**. Ao encerrar a sessão, **só o EC2 é parado** — control plane do EKS, NAT Gateway e ELB **continuam cobrando**. Um EKS esquecido no ar drena o crédito em poucos dias e, se estourar, o ambiente é perdido.

## Decisão

1. **Ambiente principal: `kind` local.** O Terraform (#69) sobe um cluster `kind` com metrics-server e Postgres. É onde desenvolvemos e validamos os manifestos de `/k8s`, o HPA e o CD. Vantagem: grátis, offline, reprodutível, sem risco de orçamento. Já validado ponta a ponta no #68.

2. **Ambiente de nuvem: AWS Learner Lab (EKS), sob demanda e efêmero.** O mesmo `/k8s` roda num EKS criado com `terraform apply` e **destruído com `terraform destroy` ao fim da sessão** — nunca fica no ar. Serve para a demonstração "em nuvem real" do vídeo. A IaC referencia as roles `LabEks*`/`LabRole` existentes (resolvidas dinamicamente por nome, já que o sufixo muda num reset), usa nós pequenos (`t3.small`/`medium`) e RDS `db.t3.micro`.

3. **Modelo de CD:**
   - **CD automatizado = cluster `kind` efêmero no CI.** A cada push na `main`, o GitHub Actions sobe um `kind` no runner, aplica `/k8s`, roda um smoke-test e derruba. Prova que os manifestos aplicam de verdade a cada mudança, **sem infraestrutura persistente nem segredo de nuvem**.
   - **Deploy no EKS = runbook manual**, executado durante uma sessão do Lab para a demonstração. Automatizar o deploy no Lab é inviável porque as **credenciais rotacionam a cada 4 h/sessão** e não podem virar secret de longa duração no CI.

4. **PaaS (Railway e similares) descartada:** não usam manifestos Kubernetes nem HPA, que são requisitos da fase.

## Consequências

- O **kind local** é a entrega garantida (grátis, offline); o **EKS** é o diferencial de nuvem, com disciplina de teardown. O README documenta os dois caminhos.
- O Terraform do #69 **nunca cria IAM**: referencia `LabRole` e as roles `LabEks*` existentes. `eksctl` no fluxo padrão não serve.
- O CD do #70 é o `kind`-no-CI; o deploy no EKS fica como procedimento manual documentado.
- Operar o Lab exige disciplina: `apply` → demonstra/grava → `destroy` **na mesma sessão**, e parar RDS/EC2 que não estejam em uso.
- **Pendência humana (fora do código):** confirmar com a turma/professor se o deploy local (`kind`) é aceito como entrega principal. Em caso negativo, a demonstração no EKS passa a ser obrigatória — o desenho acima já cobre isso.

> Os detalhes operacionais da sessão (IDs da conta, ARNs exatos das roles, passo a passo para reconectar) ficam no handoff fora do repositório, não aqui, porque mudam a cada sessão e o repositório é público.
