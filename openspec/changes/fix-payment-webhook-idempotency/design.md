## Context

O Mercado Pago manda a notificação com `data.id` (id do pagamento) e o backend consulta o pagamento real na API. O
mesmo `data.id` percorre vários status ao longo do tempo (`pending` -> `approved` -> `refunded`/`charged_back`).
Idempotência por `data.id` sozinho confunde "já vi este pagamento" com "já processei este estado final".

## Decisions

- **Chave de idempotência = `<payment id>:<status real>`.** O status vem de `fetchRealPayment`, não do corpo do
  webhook. Isso também resolve a ordem: se a notificação de `approved` chegar depois do reembolso, a consulta já
  devolve `refunded`, e o sistema aplica o estado atual, não o estado que a notificação descrevia. Usa a coluna
  `WebhookEvent.externalEventId` (texto) e a restrição única existente; sem migration.
- **Gravar o evento na mesma transação dos efeitos.** O `WebhookEvent` entra por último numa `$transaction`; se a
  inserção violar a chave única (`P2002`), a transação inteira desfaz e a resposta é `duplicate: true`. Resolve a
  corrida entre duas entregas simultâneas (hoje `findUnique` e `create` são passos separados). A alternativa
  "gravar o evento primeiro como reserva" foi rejeitada: se o processamento falhasse depois da reserva, a
  reentrega seria descartada e o pagamento se perderia.
- **Só estados terminais gravam evento.** `approved`, `refunded`, `charged_back`. `rejected` e `cancelled` não ativam
  nada, não têm efeito a registrar e não gravam evento (uma reentrega custa uma consulta à API e nada mais).
- **Ativação idempotente por `Payment`.** Mesmo com a chave nova, a ativação só age se o `Payment` daquele id ainda não
  estiver `CONFIRMED`; assim reentregas de `approved` antigo (linhas anteriores à mudança de formato da chave) não
  estendem a assinatura.
- **Valor e moeda.** Comparar `Math.round(transaction_amount * 100)` com `plan.priceInCents` e `currency_id === 'BRL'`
  (a preferência é criada com `currency_id: 'BRL'` em `createCheckout`). A comparação é com o preço **atual** do plano:
  se o preço mudar entre o checkout e o pagamento, o pagamento legítimo cai em `PAYMENT_AMOUNT_MISMATCH` e fica para
  tratamento manual, com auditoria. É a escolha segura; o caso é raro e visível. Alternativa rejeitada: gravar o preço
  no `Payment` no checkout (exige migration e estado novo).
- **Revogação por `PlanAccessService.revokePaidPlan(userId)`.** Reverte a assinatura para o plano FREE ativo (o mesmo
  estado de `assignFreePlan`, sem `expiresAt`); se não houver plano FREE cadastrado, marca `CANCELED`. Alternativa
  rejeitada: sempre `CANCELED`, que deixaria o usuário sem acesso a recursos gratuitos que `assertCanGenerateAffiliateLink`
  só libera para assinatura `ACTIVE`. A regra fica no `PlanAccessService`, como manda o `CLAUDE.md` do repositório
  (limites e assinatura não são consultados ad hoc).
- **Quando revogar.** Só se o `Payment` reembolsado estava `CONFIRMED` e o usuário **não** tem outro `Payment`
  `CONFIRMED` criado depois dele (renovação mais recente). Assim o reembolso de uma cobrança antiga não derruba uma
  renovação paga. O plano da `external_reference` deve coincidir com o plano atual da assinatura; se não coincidir, o
  evento é gravado sem revogar.
- **`charged_back` mapeia para `REFUNDED`.** O enum `PaymentStatus` não tem `CHARGED_BACK`; acrescentá-lo exige
  migration. A distinção fica na auditoria (`PAYMENT_REFUNDED` x `PAYMENT_CHARGED_BACK`).
- **Janela de `ts` de 10 minutos, nos dois sentidos.** O `ts` entra no manifesto assinado, então não dá para
  falsificá-lo. O verificador aceita `ts` em segundos ou milissegundos (normaliza por magnitude, valor acima de
  `1e12` é milissegundos) até que a unidade seja confirmada na documentação oficial do Mercado Pago na tarefa 1.1.

## Risks / Trade-offs

- [A janela de `ts` pode derrubar reentregas legítimas, se o Mercado Pago reenviar com o `ts` original] -> a janela é
  defesa em profundidade: como o status vem da API e a ação é idempotente, um replay assinado não causa dano. Se a
  tarefa 1.1 mostrar (documentação ou sandbox) que as reentregas mantêm o `ts` original, **remover a janela** em vez de
  aceitar perda de notificações; o risco de perder um pagamento é pior que o de um replay inofensivo.
- [Pagamento legítimo com valor diferente do preço atual (preço mudou) não ativa] -> auditoria
  `PAYMENT_AMOUNT_MISMATCH` com o id do pagamento; o suporte ativa à mão. Aceito por ser o lado seguro.
- [Reembolso parcial] -> o Mercado Pago só muda o `status` para `refunded` no reembolso total; o parcial não é tratado
  aqui (fora de escopo, registrado no proposal).
- [Reentrega de `approved` de pagamento já `CONFIRMED`] -> no-op por desenho, mas um pagamento que o usuário refez com
  o mesmo `external_reference` e outro id é um pagamento novo e ativa/renova normalmente.
