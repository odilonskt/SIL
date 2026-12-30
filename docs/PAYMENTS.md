# Pagamentos (Mercado Pago)

Código: `packages/backend/src/modules/payments/`, em camadas (como `modules/zapi/`): `domain/` (regras e a porta
`PaymentProvider`, sem Nest, Prisma nem HTTP), `application/` (casos de uso, usa o `PrismaService` direto),
`infrastructure/` (Mercado Pago, assinatura do webhook, fila) e `presentation/` (rotas e DTOs). Um segundo provedor
entra implementando a porta e sendo registrado em `payments.module.ts`.

## Provedor

O único provedor é o Mercado Pago, pelo **Checkout Pro** (o comprador paga na página do Mercado Pago; nenhum dado de
cartão passa pelo SIL). Só **BRL**. A Stripe foi removida: pagamentos antigos ficam no banco com `provider = "stripe"`
(só leitura) e assinaturas já pagas valem até `expiresAt`. As linhas `PlanPrice` em USD/EUR continuam no banco, sem uso.

| | |
| --- | --- |
| Preço | `PlanPrice(planId, "brl")`, menos o desconto de indicação calculado no servidor |
| Prazo do checkout | 1 hora (`CHECKOUT_TTL_MS`) |
| Webhook | `POST /api/v1/payments/webhooks/mercadopago` (`x-signature`) |

`POST /payments/checkout` recebe `planId` (e, opcionalmente, `provider: "mercadopago"` e `currency: "brl"`; outros
valores respondem 400) e devolve `checkoutUrl`, `transactionId` e `expiresAt`.

## Id do pagamento

`Payment.id` (uuid) nasce no checkout e é o número da transação até o recibo. Vai ao Mercado Pago como
`external_reference` (só o id, sem dado pessoal) e como `X-Idempotency-Key` da preferência. A preferência leva ainda o
e-mail do comprador (preenche o campo) e o nome `SIL` na fatura.

`Payment.externalReference` nasce `pending:<id>` e vira o id do pagamento no Mercado Pago na confirmação;
`providerPaymentIntentId` guarda o mesmo id.

## Retorno ao site

| Compra | Sucesso | Falha | Pendente (Pix, boleto) |
| --- | --- | --- | --- |
| Plano | `/settings/billing?status=success` | `?status=failure` | `?status=pending` |
| Pacote de posts | `/bots?pack=success` | `?pack=cancel` | `?pack=pending` |

O retorno nunca ativa nada: quem ativa é o webhook (ou a reconciliação).

## Estados

O estado vem sempre de `GET /v1/payments/{id}`, nunca do corpo da notificação.

| Status no Mercado Pago | Efeito |
| --- | --- |
| `approved` | Confere valor e moeda, ativa a assinatura ou credita o pacote |
| `approved` + `partially_refunded` | Não revoga; audita `PAYMENT_PARTIAL_REFUND` |
| `pending`, `in_process`, outros | Nada é gravado (Pix/boleto em aberto) |
| `rejected`, `cancelled` | `PENDING` -> `FAILED` e e-mail ao comprador |
| `refunded` | `REFUNDED` + revoga |
| `charged_back` | Revoga na abertura e alerta; `status_detail = settled` audita a perda |
| `charged_back` + `reimbursed` | Disputa ganha: restaura |

- **Expiração:** o job `expire-pending` (a cada 5 min, só com `MERCADOPAGO_ACCESS_TOKEN`) primeiro procura pagamento
  aprovado pela `external_reference` (recupera webhook perdido) e só então marca `EXPIRED`. Aprovação depois de
  `EXPIRED` ou `FAILED` ainda confirma; para o webhook perdido nesse caso, o job relê os `EXPIRED` e `FAILED` dos
  últimos 7 dias (cada um no máximo a cada 6 h, 100 por rodada).
- **Boleto e Pix:** vencem em 3 dias (`date_of_expiration` da preferência); pago depois disso, o Mercado Pago devolve o
  valor ao pagador.
- **Renovação empilhada:** contestação ganha devolve o acesso até o `periodEnd` gravado. Reembolsar a renovação mais
  recente leva ao FREE mesmo havendo período anterior pago (decisão do dono pendente).
- **Cobrança em dobro:** segundo pagamento aprovado do mesmo checkout não muda nada no plano, audita
  `PAYMENT_DUPLICATE_CHARGE` e alerta. O reembolso é manual, no painel do Mercado Pago.
- **Aprovado depois de estornado:** nunca reativa (`PAYMENT_APPROVED_AFTER_REVERSAL`).

## Segurança do webhook

1. Corpo acima de 64 KB: `413`.
2. `x-signature` (HMAC-SHA256 sobre `data.id`, `x-request-id` e `ts`), comparada em tempo constante; `ts` fora de 24 h
   é recusado. Falha = `401`, sem consultar o Mercado Pago nem gravar no banco. Janela larga de propósito: o efeito é
   idempotente e o estado vem da API.
3. Consulta o pagamento na API antes de confiar em qualquer estado.
4. `WebhookEvent` idempotente (chave `id:status:status_detail`), claim atômico e efeitos na mesma transação, com trava
   por pagamento e por usuário.
5. Valor ou moeda diferente do `Payment` gravado: não ativa, marca `FAILED`, audita `PAYMENT_AMOUNT_MISMATCH`.
6. Logs nunca levam payload, token nem dado pessoal.

## Alertas

Com `PAYMENT_ALERT_EMAIL` definido, chega e-mail em: valor divergente, pagamento sem checkout correspondente,
cobrança em dobro, aprovado depois de estorno, contestação (chargeback) e 10 assinaturas inválidas na mesma hora (um
aviso por hora, contado por instância). Em produção a variável é obrigatória; fora dela, sem ela o alerta fica só no log.

## Funil de vendas

Contadores diários próprios, sem cookie, IP ou id de usuário.

- `POST /payments/funnel` `{ "step": "pricing_view" | "subscribe_click" }`: público, 10 por minuto por IP, `204`.
- `GET /payments/admin/funnel?days=30` (1 a 90, só `ADMIN`): `days`, `pricingViews`, `subscribeClicks`,
  `checkoutsCreated`, `paid`, `pending`, `failed`, `expired`. Os cinco últimos vêm das linhas de `Payment` (plano e
  pacote) criadas no período; `checkoutsCreated` inclui também os reembolsados. Dias em UTC.
- Limites: os dois primeiros números ficam só no Redis (perdidos se a instância for trocada ou limpa) e, por a rota ser
  pública, podem ser inflados. São métrica de acompanhamento, não de cobrança.

## Para ligar em produção

**Antes do deploy** (o código novo não recebe mais eventos da Stripe): confirmar no painel da Stripe, em modo live, que
não há sessão de checkout aberta, pagamento pendente nem cobrança ainda no prazo de reembolso ou contestação. Em
2026-12-30 a conta live mostrava 0 sessões e 0 cobranças; conferir de novo no dia.

1. No painel do Mercado Pago (Suas integrações), criar a aplicação com Checkout Pro e copiar o **Access Token de
   produção**: `MERCADOPAGO_ACCESS_TOKEN`.
2. Em Webhooks, modo produção: URL `https://<api>/api/v1/payments/webhooks/mercadopago`, evento **Pagamentos**;
   copiar a assinatura secreta: `MERCADOPAGO_WEBHOOK_SECRET`.
3. Definir `API_BASE_URL` (sem `/api/v1`), `FRONTEND_URL` e `PAYMENT_ALERT_EMAIL`. Em produção o boot falha sem eles,
   sem o segredo, ou com token `TEST-`.
4. No ECS, as três chaves de `app_secret_keys` (`MERCADOPAGO_ACCESS_TOKEN`, `MERCADOPAGO_WEBHOOK_SECRET`,
   `PAYMENT_ALERT_EMAIL`) precisam existir no segredo `sil/prod/app`, senão a tarefa não sobe.
5. Ativar o Pix na conta (chave Pix cadastrada), ou ele não aparece no checkout.
6. Fazer uma compra real de valor baixo e reembolsar pelo painel: confere ativação e revogação.

## Teste manual (credenciais de teste)

Usar só contas e credenciais de teste do Mercado Pago, com o backend exposto por um túnel HTTPS em `API_BASE_URL` (o
Mercado Pago não alcança `localhost`). Pagar com os cartões de teste da documentação.

Com `FRONTEND_URL` em `http://localhost` não há retorno automático ao site (o Mercado Pago só aceita `auto_return`
com https). Em loja de teste, o e-mail da conta que compra precisa ser de usuário de teste (`…@testuser.com`).

1. Aprovado: assinar um plano; `Payment` `CONFIRMED` e assinatura `ACTIVE`.
2. Recusado: cartão de recusa; `Payment` `FAILED`, e-mail ao comprador, plano inalterado.
3. Pix/boleto: volta em `?status=pending`; o plano só ativa quando o pagamento aprova.
4. Assinatura inválida: `POST` no webhook com `x-signature` errada responde `401` sem linha em `WebhookEvent`.
5. Reembolso pelo painel: `Payment` `REFUNDED` e plano revogado.
6. Webhook perdido: bloquear a notificação, pagar, esperar o `expire-pending`; o `Payment` deve virar `CONFIRMED`.
7. Assinatura das notificações vindas da `notification_url` da preferência: confirmar que passam no `x-signature` com o
   segredo do painel (sem `401` no log).
8. Pagamento dividido em dois cartões: cada parte chega com valor menor que o do checkout e hoje cai em
   `PAYMENT_AMOUNT_MISMATCH`. Conferir o que o Mercado Pago envia antes de vender.
9. Boleto e Pix: conferir no comprovante o vencimento de 3 dias, mesmo com a preferência valendo 1 hora.

## Não confirmado

- O significado de `charged_back` + `reimbursed` (tratado como disputa ganha) segue a documentação de pagamentos; a da
  Orders API descreve o termo de outro jeito. Conferir na primeira contestação real.
- Nada acima foi executado contra o Mercado Pago de verdade: os testes usam respostas simuladas.

## Pendências de produto

- Venda em outra moeda e checkout de cripto/stablecoin: fora desta entrega (a porta já permite outro provedor).
- Comissão de indicação continua só para pagamentos de plano em BRL.
