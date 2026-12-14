## Why

O dono não tem onde ver, dentro do produto, quanto a IA já gastou no mês nem se o backend está de pé (issue `#940`).
O orçamento de IA é de **R$ 50 por mês no Gemini** (anotado em `.env.example` e em `docs/ENVIRONMENT_VARIABLES.md`
pelo commit `chore(infra)` de 2026-12-11, hoje "controle manual no Google Cloud"); `AI_COST_CEILING_CENTS` existe no
`env.schema.ts` mas nenhum código o lê. Hoje:

- `AiContentService.callProvider` (`packages/backend/src/modules/content/ai-content.service.ts`) já lê
  `usageMetadata` (`promptTokenCount`, `candidatesTokenCount` + `thoughtsTokenCount`), mas só devolve os tokens ao
  chamador, que os grava em `AiGeneration` **por usuário**, sem o **modelo** e sem a chamada que falha na validação
  (ver `design.md` D1).
- `GET /status` (`modules/health/health.controller.ts`) é público e só diz `up`/`down`; não mostra versão, uptime nem
  latência, e não é lugar para expor isso.
- Não existe página de monitoramento em `/admin` (hoje: users, products, coupons, bots, bot-templates, support).

Quem sente: o dono/admin, que só descobre estouro de orçamento na fatura do Google.

## What Changes

- Página **`/admin/monitoramento`** (só `ADMIN`) com dois blocos: **IA** e **Saúde**.
- **Bloco IA**: nova tabela Prisma `AiUsage` (`model`, `inputTokens`, `outputTokens`, `createdAt`; **sem** texto de
  prompt, resposta, `userId` ou qualquer dado pessoal). `ai-content.service.ts` grava **uma linha por chamada ao
  Gemini**, lendo `usageMetadata` da resposta; falha ao gravar só é logada e nunca derruba a geração. Endpoint admin
  agrega o **mês corrente, todos os usuários somados**: chamadas, tokens de entrada/saída, **custo estimado em R$**
  contra o orçamento mensal (`AI_MONTHLY_BUDGET_BRL`, padrão 50), percentual usado e nível de alerta (`ok`, `warning`
  a partir de 80%, `exceeded` a partir de 100%). **Só alerta; nunca bloqueia a IA.**
- Custo = tokens x preço por modelo (US$ por milhão de tokens) x câmbio USD->BRL (`AI_USD_BRL_RATE`, constante
  configurável e documentada). Preços vêm da skill `ia-docs` (`references/custo-limites.md`, lida em 2026-12-04); o
  que não foi confirmado fica marcado **"Não verificado"** na doc e na UI (modelo sem preço conhecido não vira R$ 0).
- **Bloco Saúde**: endpoint admin com **versão** do backend, **uptime** do processo e **ping ao banco e ao Redis**
  (status + latência em ms). Não consulta o ECS e não amplia IAM.
- Documentar as variáveis novas em `docs/ENVIRONMENT_VARIABLES.md` e no `.env.example`.

### Fora de escopo

Bloquear ou degradar a IA ao estourar o orçamento; integrar a API de faturamento do Google Cloud (o número é
**estimativa**, não fatura); mostrar tarefas/serviços do ECS ou qualquer chamada AWS; notificação por e-mail/WhatsApp
do alerta (o alerta aparece só na página); histórico por usuário ou por dia (agregado do mês corrente apenas); migrar
`AiGeneration` para `AiUsage`.

## Capabilities

### New Capabilities

- `admin-ai-usage`: registro de uso de IA por chamada ao provedor e agregado mensal com custo estimado e alerta.
- `admin-service-health`: endpoint admin de versão, uptime e ping de dependências, e a página `/admin/monitoramento`
  que exibe os dois blocos.

## Impact

- Backend: `modules/content/ai-content.service.ts` (gravar `AiUsage` na chamada ao provedor), novo serviço de
  monitoramento admin (controller `@Roles('ADMIN')`, rotas `admin/monitoring/*`), `prisma/schema.prisma` (modelo
  `AiUsage`), `config/env.schema.ts`.
- **Migration nova** para `AiUsage` (nunca editar as existentes). Tabela só com índice em `createdAt`.
- Env novas (Zod, `env.schema.ts`): `AI_MONTHLY_BUDGET_BRL` (padrão 50), `AI_USD_BRL_RATE` (padrão a confirmar,
  **Não verificado**), `APP_VERSION` (opcional). Atualizar `docs/ENVIRONMENT_VARIABLES.md` e `.env.example`.
- Frontend: `packages/frontend/src/app/admin/monitoramento/{page,loading}.tsx`, componentes dos blocos IA e Saúde,
  item na `admin-sidebar.tsx`, textos nos 7 idiomas (`messages/{ar,en,es,ja,ko,pt,zh}.json`).
- **Conflito provável com a branch `feat/admin-metricas-clientes` (worktree `../wt-admin`)**: ela cria
  `modules/admin/` (`AdminModule`, `admin/customers`), mexe em `app.module.ts`, `env.schema.ts`, `admin-sidebar.tsx`,
  `messages/*.json` e `docs/business-rules/`. Ver `design.md` D4.
- Regras: BR-CONT-002 (IA limitada, controle de custo do provedor), BR-USER-001 (papel lido do banco no servidor).
  Nenhum valor comercial novo: R$ 50/mês é orçamento do dono, não limite de plano; a cota por usuário não muda.
