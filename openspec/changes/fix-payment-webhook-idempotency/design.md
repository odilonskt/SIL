## Context

O Mercado Pago manda a notificação com `data.id` (id do pagamento) e o backend consulta o pagamento real na API. O
mesmo `data.id` percorre vários status ao longo do tempo (`pending` -> `approved` -> `refunded`/`charged_back`).
Idempotência por `data.id` sozinho confunde "já vi este pagamento" com "já processei este estado final".

## Decisions

- **Chave de idempotência = `<payment id>:<status real>`.** O status vem de `fetchRealPayment`, não do corpo do
  webhook. Se a notificação de `approved` chegar depois do reembolso, a consulta já devolve `refunded`, e o sistema
  aplica o estado atual. A consulta à API acontece sempre (a chave só se conhece depois dela), inclusive em reentrega.
- **Registro do evento ANTES dos efeitos, claim atômico dentro da transação (revisa a versão original desta change).**
  A versão original gravava o evento por último e rejeitava gravar primeiro "porque uma falha depois da reserva
  descartaria a reentrega". Com `WebhookEvent.status` (change `add-payment-webhook-reconciliation`) esse risco some:
  o evento nasce `RECEIVED` (upsert atômico, `attempts` incrementa a cada entrega); só `PROCESSED`/`IGNORED` são
  tratados como duplicata; `RECEIVED`/`FAILED` são reprocessados. Dentro de uma `$transaction`, um `updateMany` com
  `where status != PROCESSED` faz o claim (entregas simultâneas bloqueiam na mesma linha e só uma vence) e os efeitos
  rodam em seguida; se algo lançar, a transação desfaz tudo, inclusive o claim, e o evento é marcado `FAILED` (fora da
  transação, sem mascarar o erro original) e o erro sobe como 500 para o provedor reentregar.
- **Só estados terminais gravam evento.** `approved`, `refunded`, `charged_back`. `pending`, `rejected`, `cancelled`
  etc. não têm efeito a registrar e não gravam evento (uma reentrega custa uma consulta à API e nada mais).
- **Ativação idempotente por `Payment`.** Mesmo com a chave nova, a ativação é no-op se o `Payment` daquele id já está
  `CONFIRMED` (linhas anteriores à mudança de formato da chave não estendem a assinatura).
- **Valor e moeda.** `Math.round(transaction_amount * 100)` contra `plan.priceInCents` ou, para indicado, contra o
  preço com desconto (`ReferralsService.acceptedPaidCents`), e `currency_id === 'BRL'`. Preço do plano alterado entre
  checkout e pagamento cai em `PAYMENT_AMOUNT_MISMATCH` (auditoria, 200, tratamento manual): lado seguro. Efeito
  colateral assumido: o teste antigo "pago abaixo do preço sem indicação é ativado e auditado como reuso" passou a
  esperar `PAYMENT_AMOUNT_MISMATCH` (comportamento exigido pelo #33).
- **Referência ou plano desconhecidos** (inclui o defeito `[qa]` que tinha `it.failing`): não ativa, audita
  `PAYMENT_UNMATCHED_REFERENCE` (sem `userId`, a referência não é confiável) e marca o evento `PROCESSED`. Isso
  corrige de passagem o descarte silencioso, mas **não fecha #92** (pagamento sem plano), que segue com o seu escopo.
- **Revogação por `PlanAccessService.revokePaidPlan(userId, tx?)`.** Reverte a assinatura para o plano FREE ativo
  (sem `expiresAt`); sem plano FREE, `CANCELED`; sem assinatura, no-op. Aceita o cliente da transação para revogar na
  mesma transação do evento. Só revoga se o `Payment` estava `CONFIRMED`, o usuário não tem outro `Payment` `CONFIRMED`
  confirmado depois (ordem por `Payment.confirmedAt`, não por `createdAt`, que é o do checkout; linhas antigas sem
  `confirmedAt` caem no `createdAt`) e a assinatura ainda está no plano da `external_reference`. A linha da
  assinatura é travada (`SELECT ... FOR UPDATE`) antes dessa decisão, na mesma ordem do `approved` (assinatura, depois
  pagamento, sem deadlock), para uma renovação concorrente não ser revogada logo após pagar.
- **`charged_back` mapeia para `REFUNDED`.** O enum `PaymentStatus` não tem `CHARGED_BACK` (migration de enum não
  vale aqui); a distinção fica na auditoria (`PAYMENT_REFUNDED` x `PAYMENT_CHARGED_BACK`).
- **Conversão de indicação fora da transação, depois do commit.** `ReferralsService.recordConversion` é idempotente
  (unique em `paymentId`/`referredUserId`) e usa o próprio cliente Prisma; uma falha nela volta o evento para `FAILED`
  e sobe como 500: o dinheiro já está tratado e não é desfeito, mas a reentrega do provedor (ou o reprocesso do admin)
  devolve a mesma conversão (um `approved` de `Payment` já `CONFIRMED` só reaplica a conversão, sem reativar o plano)
  e a comissão não se perde. Antes a falha só era logada e a comissão sumia, porque o evento já estava `PROCESSED`.
- **`ts`: unidade, reentrega e janela (tarefa 1.1, pesquisa feita em 2026-11-06).**
  - Unidade: as páginas oficiais de webhooks do Mercado Pago divergem. Um exemplo traz `ts=1704908010` (10 dígitos,
    segundos) e outro `ts=1742505638683` (13 dígitos, milissegundos). A doc não declara a unidade. Decisão: normalizar
    pela magnitude (valor acima de `1e12` é milissegundos).
  - Reentrega: a doc diz que o Mercado Pago reenvia "a cada 15 minutos" até receber resposta e que, depois da terceira
    tentativa, o intervalo aumenta, sem prazo final e **sem dizer se a reentrega assina um `ts` novo ou reaproveita o
    original**. Não encontrei no material oficial nenhuma orientação de janela anti-replay (a sugestão de comparar o
    `ts` com o horário de recebimento aparece só como tolerância opcional a atraso).
  - Decisão (mais segura sob incerteza): rejeitar `ts` não numérico e `ts` a mais de **24 h** do relógio, nos dois
    sentidos, com HMAC válido. A janela de 10 min da versão original foi descartada: se o `ts` for preservado, a segunda
    reentrega (15 min) já seria recusada com 401 para sempre e o pagamento aprovado se perderia. 24 h cobre qualquer
    cadência plausível e ainda recusa uma assinatura capturada há dias. Como a ação é idempotente e o status vem da API
    (nunca do corpo assinado), um replay dentro da janela é inofensivo; a janela é defesa em profundidade, não controle
    primário.
  - A recusa devolve o mesmo 401 genérico de assinatura inválida (não vaza o motivo).
  - **Incerteza registrada:** não confirmado em sandbox se a reentrega renova o `ts`. Ação de acompanhamento: confirmar
    com uma notificação real reenviada e, se renovar, estreitar a janela (a constante `REPLAY_WINDOW_SECONDS` é única).

- **Auditoria de segurança do PR #379 (task 2.5): decisões dos achados MÉDIOS.**
  - *Corrida approved x refunded (achado 4).* Escolhida a opção do lock: `pg_advisory_xact_lock(hashtext('mercadopago:<id>'))`
    nos dois fluxos, depois do claim e antes de ler o Payment. Foi preferida a `SELECT ... FOR UPDATE` porque, no
    cenário perigoso, a linha do `Payment` AINDA NÃO EXISTE (o `approved` a cria), então não há linha para travar. O lock
    sozinho não cobre o caso em que o `approved` foi consultado na API antes do reembolso mas só entra na transação
    depois de o `refunded` já ter commitado sem efeito; por isso o `approved` também consulta se há evento de reversão
    `PROCESSED` do mesmo id e, havendo, é no-op registrado. Juntos fecham as duas ordens. A alternativa "deixar o
    `refunded` sem `CONFIRMED` como RECEIVED" foi descartada: deixaria evento pendente sem fim para reembolsos legítimos
    de pagamentos nunca vistos. `$executeRaw` e não `$queryRaw` porque a função devolve `void`.
  - *Estado terminal (achado 3).* `REFUNDED` nunca é sobrescrito: o `upsert` do caminho Stripe passou a `update: {}`, e o
    Mercado Pago só promove um PENDING.
  - *PENDING obrigatório (achado 5).* Implementado com `Payment.planId` (migration nova, expand-only, nullable, sem FK,
    timestamp 20261107050000). Sem PENDING que bata em usuário, plano, provedor e status, não ativa. Custo aceito: um
    pagamento cuja preferência foi criada ANTES deste deploy (referência de 2 segmentos), por exemplo um Pix aprovado
    horas depois, deixa de ativar sozinho e cai em `PAYMENT_UNMATCHED_REFERENCE` + `MISSING_LOCAL` na reconciliação
    (ativação manual pelo suporte). **Pergunta ao dono do produto:** aceitar uma janela de compatibilidade (por exemplo
    48 h após o deploy) em que a referência de 2 segmentos ainda ative com a checagem de valor? Padrão atual: não.
  - *Pool de conexões (achado 2).* A leitura de indicação dentro da transação usa o `tx` (assinatura opcional).
  - *Reconciliação (achado 1).* `fetchWithTimeout` em `searchPayments` e truncamento visível (warn + AuditLog + resumo).
  - *Fora de escopo, com issue:* Stripe sem conferência de valor/moeda e claim não atômico; `Payment.ipAddress` sem
    retenção/anonimização na exclusão de conta.

## Risks / Trade-offs

- [Janela de 24 h aceita replay de assinatura capturada há menos de um dia] -> inofensivo (idempotente, status da API).
- [Pagamento legítimo com valor diferente do preço atual (preço mudou) não ativa] -> auditoria com o id do pagamento;
  suporte ativa à mão e a reconciliação diária também o sinaliza. Aceito por ser o lado seguro.
- [Reembolso parcial] -> o Mercado Pago só muda o `status` para `refunded` no reembolso total; o parcial não é tratado
  aqui (fora de escopo).
- [Desconto de indicação mudou entre checkout e webhook] -> `REFERRAL_DISCOUNT_PERCENT` alterado nesse intervalo faria
  o valor cobrado divergir; cai em `PAYMENT_AMOUNT_MISMATCH` (lado seguro, caso raro).
- [Dois processamentos simultâneos de um evento `RECEIVED` deixado por um crash] -> o claim por `updateMany` serializa.
