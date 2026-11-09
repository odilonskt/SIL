## Decisions

- **Gravar antes de processar.** O evento nasce `RECEIVED` por `upsert` atômico (chave única `provider + externalEventId`,
  `attempts` soma a cada entrega). Só `PROCESSED`/`IGNORED` contam como duplicata: `RECEIVED` (crash no meio) e `FAILED`
  são reprocessados, e os efeitos são idempotentes (ver `fix-payment-webhook-idempotency`). `IGNORED` fica reservado
  (hoje ninguém o grava no Mercado Pago, porque status não terminal não grava evento, e o Stripe ignora sem gravar).
- **Falha sobe como 500.** O Mercado Pago reentrega sozinho (a cada 15 min); o admin reprocessa depois que ele desiste.
  `lastError` guarda só a mensagem truncada em 500 caracteres.
- **Reprocessar relê o provedor.** O reprocessamento consulta o estado real atual e passa pelo mesmo pipeline do
  webhook. Se o estado real mudou desde a falha (ex.: `approved` -> `refunded`), o evento antigo vira `IGNORED` e o novo
  estado é tratado sob a chave nova.
- **Reconciliação só registra.** Sem correção automática: dinheiro é decisão humana. Registro em `AuditLog` (sem
  `userId`, só id do provedor e tipo), deduplicado por `action + entityId` para não renotificar todo dia; uma
  notificação por execução a cada `ADMIN` ativo, com ids e tipos (nunca e-mail, valor ou referência). A notificação
  sai ANTES de gravar o `AuditLog` (que é o dedupe): se ela falhar, o retry do job ainda vê a divergência como nova;
  no pior caso um aviso se repete (ou só parte dos `ADMIN` o recebeu duas vezes).
- **Período de carência de 30 min.** Divergência de pagamento atualizado há menos de 30 min pode ser webhook em trânsito
  (reentrega a cada 15 min); só depois disso vira achado.
- **Só cobranças deste sistema.** Pagamentos do provedor cujo `external_reference` não segue `<userId>:<planId>[:<id>]`
  são ignorados (a conta do provedor pode ter outras cobranças).
- **Webhook perdido com `Payment` ainda `PENDING`.** Se não há `Payment` pelo id do provedor mas o 3º segmento da
  referência aponta para a linha criada no checkout, o achado é `STATUS_MISMATCH` (não `MISSING_LOCAL`).
- **Agendamento.** `upsertJobScheduler` com id fixo (reiniciar não duplica), `pattern: '0 6 * * *'`, 3 tentativas.
  Teto de 20 páginas de 50 por execução (`searchPayments`), então a execução nunca fica em laço aberto.

## Risks / Trade-offs

- [Reconciliação não testada contra a API real] -> o formato de `GET /v1/payments/search` (paginação por `offset`,
  `paging.total`, `results`) vem da doc oficial e é coberto por testes com `fetch` simulado; validar em sandbox.
- [Mais de 1000 pagamentos na janela] -> o teto de páginas corta a lista; aumentar `RECONCILE_DAYS` não ajuda nesse caso.
  Hoje o volume do SaaS é bem menor; revisar se crescer.
- [`attempts` conta entregas, não só tentativas de efeito] -> reentrega de evento já `PROCESSED` também incrementa.
  Aceito: indica quantas vezes o provedor reenviou.
