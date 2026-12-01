Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`.
Nenhum segredo, token ou id real de pagamento entra em teste, log ou PR: use fixtures sintéticas.

## 1. Janela de timestamp na assinatura (backend)

- [x] 1.1 Confirmar na documentação oficial do Mercado Pago a unidade do `ts` e se as reentregas mantêm o `ts` original. Resultado registrado em `design.md`: unidade inconsistente entre páginas (10 e 13 dígitos), reentrega a cada 15 min sem informar se o `ts` é renovado; decisão: janela de 24 h e normalização por magnitude (a janela de 10 min foi descartada). Verificar com a seção "ts" de `design.md`
- [x] 1.2 Em `utils/verify-mercadopago-signature.spec.ts`, usar relógio simulado e cobrir: recente, 20 min, limite de 24 h, mais antigo, futuro, não numérico, decimal/sinal, milissegundos e o `ts` de 2023 das fixtures antigas. Verificar com `yarn --cwd packages/backend test --testPathPattern=verify-mercadopago-signature`
- [x] 1.3 Em `verify-mercadopago-signature.ts`, rejeitar `ts` não inteiro ou fora de 86400 s do relógio (normalizando segundos/milissegundos pela magnitude), com `now` injetável só para teste. Verificar com o mesmo comando passando

## 2. Idempotência, valor e revogação (backend)

- [x] 2.1 Cenários de `revokePaidPlan` em `shared/plan-access/plan-access.service.spec.ts` (FREE sem `expiresAt`, `CANCELED` sem FREE, sem assinatura, cliente transacional). Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access.service`
- [x] 2.2 Implementar `PlanAccessService.revokePaidPlan(userId, tx?)`. Verificar com o mesmo comando e `yarn --cwd packages/backend type-check`
- [x] 2.3 `payments.webhook-integrity.spec.ts` (Prisma em memória com rollback de transação): `pending` -> `approved`, aprovação duplicada, entregas simultâneas, falha no meio, `Payment` já `CONFIRMED`, valor/moeda/centavos/desconto de indicação, `refunded`, `charged_back`, renovação mais recente, reembolso sem confirmado e duplicado. **Contra o código antigo FALHARAM** (14 de 15 cenários executados no recorte): `pending` -> `approved`, os 6 status não terminais (gravavam evento), entregas simultâneas, falha no meio, valor menor, `refunded`, `charged_back` e reembolso duplicado. Verificar com `yarn --cwd packages/backend test --testPathPattern=payments.webhook-integrity`
- [x] 2.4 Em `payments.service.ts`: `currency_id` em `MercadoPagoPayment`; só status terminal; evento `RECEIVED` antes dos efeitos e claim atômico na `$transaction`; valor e moeda com `PAYMENT_AMOUNT_MISMATCH`; ativação no-op se `CONFIRMED`; `refunded`/`charged_back` com `REFUNDED`, auditoria e `revokePaidPlan`; `PlanAccessModule` em `payments.module.ts`. Verificar com `yarn --cwd packages/backend test --testPathPattern="payments|plan-access" && yarn --cwd packages/backend type-check`
- [x] 2.5 `security-review` sobre o diff dos grupos 1 e 2 (auditoria do PR #379). Achados MÉDIOS corrigidos com teste: (1) `searchPayments` com `fetchWithTimeout` e truncamento visível; (2) leitura de indicação com `tx` dentro da transação; (3) `approved` sobre `REFUNDED` é no-op com `PAYMENT_APPROVED_AFTER_REVERSAL`; (4) corrida approved x refunded: advisory lock por pagamento + checagem de reversão já processada. BAIXOS: PENDING do checkout obrigatório (`Payment.planId`, migration `20261107050000`), `fetchRealPayment` só aceita dígitos; Stripe (valor/moeda, claim atômico) e retenção de `Payment.ipAddress` ficaram em issues. Decisões e a pergunta ao dono (janela de compatibilidade para referências de 2 segmentos) em `design.md`. Verificar com `yarn --cwd packages/backend test --testPathPatterns="payments|referrals.service"`. Limite: a semântica do lock e a concorrência real só um Postgres prova (specs em memória); sem e2e/Postgres local

## 3. Checkout: IP e id de transação (pedido do dono do produto)

- [x] 3.1 Testes de `createCheckout` (Payment `PENDING`, IP, `transactionId`, `external_reference` de 3 segmentos, `FAILED` se o provedor recusa) e de correlação no webhook (promoção da linha, outro usuário, 2 segmentos, segundo pagamento). Verificar com `yarn --cwd packages/backend test --testPathPattern="payments.service|payments.webhook-integrity"`
- [x] 3.2 `Payment.ipAddress` (migration `payment_checkout_ip_address`), `req.ip` no controller, `settleConfirmedPayment`. Verificar com `yarn --cwd packages/backend type-check`

## 4. Fechamento (backend)

- [x] 4.1 Suíte inteira de `payments`/`plan-access`/`referrals`, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 4.2 Prova no sandbox do Mercado Pago (credenciais de teste, nunca de produção): Pix `pending` que depois é aprovado ativa o plano; reembolso devolve ao plano FREE; confirmar se a reentrega renova o `ts`. Verificar com a captura da sequência (ids ofuscados) anexada ao PR (pendente: precisa de sandbox)

## Workflow follow-up

`qa` repete 4.2 e testa a reentrega manual pelo painel do Mercado Pago; `devops` confirma que o `MERCADOPAGO_ACCESS_TOKEN` de produção só existe no ambiente de produção e que há alerta para `PAYMENT_AMOUNT_MISMATCH` e `PAYMENT_RECONCILIATION_*`; arquivar a change só depois da revisão (`openspec archive`).
