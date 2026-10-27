Comandos `yarn` rodam no Windows (ver `CLAUDE.md` da raiz); a partir do WSL use `cmd.exe /c "cd /d <caminho> && yarn ..."`.
Em toda correção a ordem é: teste que reproduz a falha e **falha**, depois a correção, depois `security-review`.
Nenhum segredo, token ou id real de pagamento entra em teste, log ou PR: use fixtures sintéticas.

## 1. Janela de timestamp na assinatura (backend)

- [ ] 1.1 Confirmar na documentação oficial do Mercado Pago (validação de `x-signature`) a unidade do `ts` (segundos ou milissegundos) e se as reentregas mantêm o `ts` original; registrar a resposta e o link no PR. Se as reentregas mantiverem o `ts` original, **parar aqui o grupo 1** e remover o requisito "Assinatura com timestamp fora da janela é recusada" desta change (ver `design.md`). Verificar com o registro da unidade e do comportamento de reentrega no PR
- [ ] 1.2 Em `utils/verify-mercadopago-signature.spec.ts`, trocar `ts=1700000000` pelo instante atual e acrescentar os cenários do requisito (antigo, futuro, não numérico, unidade). Verificar com `yarn --cwd packages/backend test --testPathPattern=verify-mercadopago-signature` e **confirmar que os cenários de timestamp antigo e futuro FALHAM** contra o código atual
- [ ] 1.3 Em `verify-mercadopago-signature.ts`, rejeitar `ts` não numérico ou fora de 600 s do relógio (normalizando segundos/milissegundos pela magnitude, ou pela unidade confirmada em 1.1), antes de montar o manifesto. Verificar com `yarn --cwd packages/backend test --testPathPattern=verify-mercadopago-signature` passando

## 2. Idempotência, valor e revogação (backend)

- [ ] 2.1 Em `shared/plan-access/plan-access.service.spec.ts` (criar se não existir), escrever os cenários de `revokePaidPlan`: volta ao plano FREE sem `expiresAt`, `CANCELED` sem plano FREE, usuário sem assinatura não quebra. Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access.service` falhando por o método não existir
- [ ] 2.2 Implementar `PlanAccessService.revokePaidPlan(userId)` (reutilizando a busca do plano FREE de `assignFreePlan`). Verificar com `yarn --cwd packages/backend test --testPathPattern=plan-access.service && yarn --cwd packages/backend type-check`
- [ ] 2.3 Reescrever em `payments.service.spec.ts` o teste "é idempotente" para o novo contrato e acrescentar todos os cenários de `mercadopago-webhook-processing` (Pix `pending` e depois `approved`, aprovação duplicada, entregas simultâneas com `P2002`, falha no meio, ativação sobre `Payment` já `CONFIRMED`, valor menor, moeda diferente, centavos, `refunded`, `charged_back`, renovação mais recente, reembolso sem `Payment` confirmado, reembolso duplicado). Verificar com `yarn --cwd packages/backend test --testPathPattern=payments.service` e **confirmar que `pending` seguido de `approved`, valor menor, `refunded` e `charged_back` FALHAM** contra o código atual (registrar quais no PR)
- [ ] 2.4 Em `payments.service.ts`: acrescentar `currency_id` a `MercadoPagoPayment`; processar só status terminal; gravar `WebhookEvent` (`"<id>:<status>"`) por último numa `$transaction` junto dos efeitos, convertendo `P2002` em `duplicate: true`; checar valor e moeda com auditoria `PAYMENT_AMOUNT_MISMATCH`; tornar a ativação no-op se o `Payment` já é `CONFIRMED`; tratar `refunded`/`charged_back` com `Payment` `REFUNDED`, auditoria e `PlanAccessService.revokePaidPlan`, respeitando a regra da renovação mais recente. Importar `PlanAccessModule` em `payments.module.ts`. Verificar com `yarn --cwd packages/backend test --testPathPattern="payments|plan-access" && yarn --cwd packages/backend type-check`
- [ ] 2.5 Rodar `security-review` sobre o diff dos grupos 1 e 2 (foco: nenhum caminho ativa plano sem valor e moeda conferidos; nenhum caminho grava evento antes do efeito; a transação cobre evento e efeitos). Verificar com o relatório sem achado de severidade média ou alta em aberto

## 3. Fechamento (backend)

- [ ] 3.1 Rodar a suíte inteira, tipos e lint sem `--fix`. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 3.2 Prova no sandbox do Mercado Pago (credenciais de teste do ambiente, nunca de produção): pagamento Pix `pending` que depois é aprovado ativa o plano; reembolso devolve ao plano FREE. Verificar com a captura da sequência de eventos (ids ofuscados) anexada ao PR

## Workflow follow-up

`qa` repete 3.2 e testa a reentrega manual pelo painel do Mercado Pago; `devops` confirma que o `MERCADOPAGO_ACCESS_TOKEN` de produção só existe no ambiente de produção e que há alerta para `PAYMENT_AMOUNT_MISMATCH` nos logs de auditoria; decidir em change própria a reconciliação periódica (fora de escopo aqui); arquivar a change só depois da revisão (`openspec archive`).
