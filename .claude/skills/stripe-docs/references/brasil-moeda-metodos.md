# Brasil: moeda, Pix, boleto, parcelamento; versão de API e do SDK

Fontes (lidas em 2026-11-30, via WebFetch):
- https://docs.stripe.com/currencies
- https://docs.stripe.com/payments/pix e https://docs.stripe.com/payments/pix/accept-a-payment.md?payment-ui=checkout
- https://docs.stripe.com/payments/boleto
- https://docs.stripe.com/payments/installments
- https://docs.stripe.com/api/versioning e https://docs.stripe.com/sdks/set-version.md
- https://registry.npmjs.org/stripe (npm) e https://unpkg.com/stripe@VERSAO/cjs/apiVersion.js
- https://raw.githubusercontent.com/stripe/stripe-node/master/CHANGELOG.md (lida só até o 22.3.0)

## Moeda e valor
- `amount` é inteiro na menor unidade: `1000` = USD 10,00; `10` = JPY 10. Código ISO em minúsculas.
- ISK e UGX: 2 casas na API, com a fração sempre `00`. HUF e TWD: zero decimal só nos repasses; na cobrança aceitam 2 casas.
- Mínimo de cobrança: BRL 0,50 (USD 0,50, EUR 0,50, GBP 0,30, JPY 50). Depende da moeda de liquidação da conta.
- Máximo: 8 dígitos (999.999,99) na maioria dos métodos que não são cartão; cartão até 12 dígitos, a bandeira pode limitar mais.
- No Brasil, cartões aceitos: Visa e Mastercard (conforme a página de moedas).
- Remessas de e para países com controle de câmbio (inclui o Brasil) seguem os canais autorizados.

## Pix
- Pagamento imediato, apresentação só em `brl`, cliente no Brasil; liquidação em até 2 dias úteis. Suportado em Checkout (full page, embutido), Payment Links e Elements.
- Valor mínimo R$ 0,50; máximo padrão equivalente a US$ 3.000 em BRL por pagamento. Empresas fora do Brasil pagam IOF de 3,5% (padrão: o cliente paga).
- Session com Pix: todos os itens em `brl`; linha usada uma vez para pagamento único. Habilite o Pix no Dashboard; com métodos dinâmicos ele aparece sozinho para clientes elegíveis.
- Vencimento: `payment_method_options.pix.expires_after_seconds` de 60 a 1.209.600 s (14 dias); sem valor, 14.400 s (4 h) após confirmar o PaymentIntent. Não use junto com `expires_at` do Pix. Confie em `payment_intent.payment_failed` para saber que venceu.
- Reembolso: integral ou parcial em até 90 dias, sem cancelamento. Disputa (MED): só em casos como fraude, sem evidência nem recurso; decisão final do parceiro.
- Não aceita descritor de fatura personalizado (Ebanx aparece como beneficiário). Categorias proibidas (MCC) incluem farmácia, apostas, cripto e serviços médicos.

## Boleto
- Só conta Stripe do Brasil, cliente no Brasil, `brl`; valor de R$ 5,00 a R$ 49.999,99. Confirmação em até 1 dia útil (assíncrona), liquidação em até 2 dias úteis.
- O cliente informa dados de contato e CPF/CNPJ; recebe uma página com o número e o PDF. O voucher vence em 3 dias por padrão, configurável de 0 a 60 (`payment_method_options.boleto.expires_after_days`, dias corridos, fuso America/Sao_Paulo segundo os tipos do SDK).
- Suporta Checkout, Payment Links, Elements, Invoicing e Billing; sem pagamento fora de sessão (off-session).
- Número do boleto em `payment_intent.next_action.boleto_display_details.number`.
- Disputa padrão não existe (cliente não faz estorno). Reembolso: a tabela da página do boleto marca parcial e total como não suportados, mas a página de reembolsos diz que boleto entra em `requires_action` e a Stripe pede os dados bancários ao cliente. Divergência: não decida sem testar.

## Parcelamento
- A página oficial de installments lista Mastercard Installments (4 parcelas sem juros), México e Japão. Não lista o Brasil: parcelamento de cartão no Brasil não foi confirmado.

## Pix em sandbox
- Use `000.000.000-00` como CPF e "Simular digitalização". E-mails do cliente simulam: qualquer um paga após ~3 min; `succeed_immediately@` em segundos; `expire_immediately@` expira em segundos; `expire_with_delay@` expira após ~3 min; `fill_never@` nunca paga.

## Versão da API e do SDK
- Desde `2024-09-30.acacia`: versão mensal sem quebra; duas vezes por ano uma major (ex. basil, dahlia, endive) com quebras. Versão atual da API: `2026-11-18.endive`.
- Sem `Stripe-Version`, valem a versão padrão da conta (Workbench). No stripe-node desde a v12, o SDK usa a versão de API que era a atual na sua release; `apiVersion` no construtor ou por requisição sobrescreve, o que "pode gerar tipos TypeScript imprecisos".
- Eventos de webhook usam a versão definida ao criar o endpoint; senão, a da conta. Recuperar um Event pela API devolve a estrutura da versão da conta na data do evento.
- npm `stripe`: `latest` 23.2.0 (2026-11-19, fixa `2026-11-18.endive`, Node >=20). Pins conferidos no código publicado: 18.5.0 `2025-08-27.basil` (2025-08-27, Node >=12), 19.0.0 `2025-09-30.clover`, 20.0.0 `2025-11-17.clover`, 23.2.0 `2026-11-18.endive`. Do changelog: 22.3.0, 22.6.0 e 23.0.0 são majors com quebra; 23.0.0 abandona o Node 18 e mexe na tolerância do webhook (ver references/webhooks-e-eventos.md).
- Subir de 18 para 23 cruza versões de API com quebra: leia o changelog da API (`https://docs.stripe.com/changelog`, não lido) e alinhe a versão do endpoint de webhook antes de trocar.

Não verificado: expiração em sandbox do boleto; parcelamento de cartão no Brasil por outra rota; as listas de moedas zero-decimal e de 3 casas (o resumo da página não trouxe os códigos; o SIL tem as suas em `utils/currency.ts`); limite de IOF vigente (a página avisa que pode mudar); changelog dos majors 19 a 22; Pix Automático (só citado); regras de NF-e e fiscais.
