## D1. `AiUsage` nova em vez de reaproveitar `AiGeneration`

`AiGeneration` (`schema.prisma:75`) já tem `inputTokens`, `outputTokens`, `result`, `channel`, mas tem `userId` com
`onDelete: Cascade` (apagar a conta apaga o gasto do mês), não tem `model`, e as linhas `cached = true` (zero tokens)
ficam misturadas com as chamadas reais. Decisão do dono: tabela nova `AiUsage` (`id`, `model`, `inputTokens`,
`outputTokens`, `createdAt`, `@@index([createdAt])`), sem `userId` nem texto, uma linha por chamada HTTP ao Gemini
(até 6 por pedido de geração, todas cobradas). `AiGeneration` **não muda**; a cota por usuário continua nela.
Risco: dois lugares guardam tokens (`AiGeneration` segue valendo para a cota; `AiUsage` é só custo da plataforma).
Dívida aceita: unificar fica para depois.

Gravação: dentro de `callProvider`, logo após ler `usageMetadata` e **antes** das validações de texto (a chamada foi
cobrada mesmo que o texto seja descartado). Envolvida em `try/catch` que só faz `logger.warn` sem dado do usuário;
nunca relança. Saída = `candidatesTokenCount + thoughtsTokenCount` (thinking é cobrado como saída, `ia-docs`).
Resposta sem `usageMetadata`: grava 0/0 e o modelo (a chamada existiu); resposta HTTP não-ok: não grava (sem tokens
reportados). Cache hit do SIL não chama o Gemini, então não grava.

## D2. Agregado e custo

Mês corrente = mês civil em `America/Sao_Paulo`, `createdAt >= início do mês` (`groupBy model` com `_count`/`_sum`).
Custo por modelo = `inTok/1e6 * precoEntradaUSD + outTok/1e6 * precoSaidaUSD`, somado e multiplicado por
`AI_USD_BRL_RATE`. Tabela de preço em constante tipada no backend (mesma fonte da skill `ia-docs`):

| Modelo | Entrada US$/MTok | Saída US$/MTok | Situação |
|---|---|---|---|
| `gemini-3.5-flash-lite` (pago Standard) | 0,30 | 2,50 | confirmado em `A/docs/pricing` (lido em 2026-12-04) |
| `gemini-3.1-flash-lite` | 0,25 | 1,50 | citado na mesma página; **Não verificado** (camada) |
| `gemini-2.5-flash-lite` | 0,10 | 0,40 | idem, **Não verificado** |

Modelo fora da tabela: o agregado devolve `unpricedCalls`; o total em R$ cobre só o que tem preço e a UI diz "inclui N
chamadas sem preço conhecido". Nunca R$ 0 silencioso. A camada gratuita (preço zero) não é considerada: o orçamento é
de conta paga. Câmbio: `AI_USD_BRL_RATE`, padrão documentado e **Não verificado**; o dono ajusta por env. O número é
estimativa: não bate com a fatura do Google (arredondamento, câmbio do cartão, impostos). Alerta:
`percentUsed = custoBRL / AI_MONTHLY_BUDGET_BRL x 100`; `>= 80` warning; `>= 100` exceeded. Orçamento `<= 0` é
recusado pelo Zod. Sem bloqueio: `PlanAccessService` não é tocado.

## D3. Saúde

Serviço novo mede, com `performance.now()`, `SELECT 1` no Prisma e `RedisService.ping(timeout)` (reaproveita o cliente
único; sem nova conexão). Versão: env `APP_VERSION` (injetada no build/deploy) com fallback `"desconhecida"`. Uptime:
`process.uptime()`, **por instância** (com mais de uma task no ECS cada chamada pode cair numa instância diferente; a
UI diz isso). Não reaproveita `HealthService.check` porque ele é cacheado, público e não mede latência; `GET /status`
fica intocado. Sem ECS, sem SDK da AWS, sem mudança de IAM.

## D4. Encaixe com `feat/admin-metricas-clientes` (worktree `../wt-admin`)

Essa branch já cria `modules/admin/` (`AdminModule`, `admin-customers.controller.ts` em `admin/customers`), a página
`/admin/clientes`, o item "Clientes" na `admin-sidebar.tsx`, `ADMIN_METRICS_CACHE_TTL_SECONDS` no `env.schema.ts` e
a doc `docs/business-rules/ADMIN_OPERATIONS.md` (BR-ADM-*). Esta change **não duplica**: entra no mesmo `AdminModule`
(controller novo `admin-monitoring.controller.ts` em `admin/monitoring`, mesmo padrão `@Roles('ADMIN')` + teste de
guard), usa o mesmo `DashboardShell`/`RequireRole` do `admin/layout.tsx` e o mesmo estilo de `loading.tsx`.
Ordem: implementar **depois** do merge dessa branch, ou rebasear sobre ela; os pontos de conflito são aditivos
(`app.module.ts` não precisa mudar se o controller entrar no `AdminModule`; uma linha na sidebar; chaves novas em
`messages/*.json`; variáveis no `env.schema.ts`). `add-admin-operations-panel` (fase 1: saúde de integrações e filas)
é outro escopo: o bloco Saúde daqui é só processo/banco/Redis e deve virar uma seção desse painel se ele chegar
primeiro.
