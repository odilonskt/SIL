## Why

`POST /content-templates/ai-generate` (`AiContentService.generatePersuasiveCopy`) gasta a chave da Anthropic da plataforma
a cada chamada: modelo `claude-opus-5` fixo no código, `max_tokens` 512, nenhum cache, nenhuma checagem de plano ou
cota, nenhum `@CurrentUser` (o serviço nem sabe quem chamou) e só o throttler global por IP. O custo escala com
qualquer conta logada, inclusive FREE, e textos idênticos são pagos de novo. Nome e descrição do produto entram no
prompt sem tratamento (injeção indireta de prompt: um produto cadastrado com instruções no nome pode mudar o
comportamento do modelo ou colocar links externos no texto que será publicado). Quem sente: o dono da plataforma
(custo e risco de reputação) e os usuários que publicam esse texto em canais.

Fato verificado: nenhuma tela do frontend usa a rota hoje; o risco é de chamada direta pela API.

## What Changes

- Cache do texto gerado no Redis, chave `ai:copy:{productId}:{updatedAt em ms}` (dois-pontos, padrão de
  `docs/REDIS_MODELING.md`), com TTL de 7 dias (D1, decidida). Segunda chamada igual não chama o SDK.
- Modelo vira variável `AI_CONTENT_MODEL` no `env.schema.ts` (Zod), padrão `claude-haiku-5-5`; `max_tokens` 512 mantido.
  `ANTHROPIC_API_KEY` continua opcional no schema e só é exigida (erro 400 existente) quando a rota precisa chamar o SDK.
- Rota passa a receber `@CurrentUser` e a validar para qual produto gera (isolamento A/B: produto não aprovado de outro usuário dá 404). Cota e limite por minuto vêm do grupo 7 de `harden-public-endpoint-abuse` (FREE 10 por mês, demais 100, 5 por minuto), aplicado antes.
- Cache hit grava `AiGeneration` com `cached = true`: não consome cota, conta no limite por minuto (D5, decidida).
- Mitigação de injeção: dados do produto em bloco delimitado tratado como dado, truncados e sem caracteres de
  controle; system prompt fixo e sem interpolação; saída validada (tamanho, sem URL nova). Prompt e chave nunca logados.
- Critério mínimo de qualidade antes de trocar de modelo (ver `design.md`).
- Fora de escopo: tela no frontend; mudar o contrato de resposta `{ content }`; trocar o provedor de IA; streaming;
  cache de outras rotas; Temu e demais frentes do plano.

## Dependência importante (decidida)

O grupo 7 de `harden-public-endpoint-abuse` é aplicado **antes** e é a base da cota: `PlanAccessService.assertCanGenerateAi`
(sem `PlanFeatureGuard`, que bloquearia FREE), tabela `AiGeneration` (`id`, `userId`, `productId?`, `cached`, `createdAt`),
`Plan.maxAiGenerationsPerMonth` e a migration já criada `20261103000000_ai_generation_quota`. Esta change entra por cima
**só** com cache, modelo menor e anti-injeção, sem schema próprio. Ver `design.md` (D2) para a ordem e o plano B.

## Capabilities

### New Capabilities
- `ai-content-cost-control`: cache, modelo configurável, escopo por usuário/produto, limite e blindagem de prompt da geração de texto por IA.

### Modified Capabilities
- Nenhuma em `openspec/specs/` (a capability `ai-generation-quota` existe só como delta na change `harden-public-endpoint-abuse`).

## Impact

- Backend: `packages/backend/src/modules/content/` (`ai-content.service.ts`, `content-templates.controller.ts`,
  `content.module.ts`, novo cliente Redis/cache do módulo, specs), `src/config/env.schema.ts`, `.env.example`
  (`packages/backend/.env.example`, `packages/backend/.env.docker.example` e raiz), `docs/ENVIRONMENT_VARIABLES.md`,
  `docs/REDIS_MODELING.md` (nova chave).
- Schema/migration: **nenhuma nesta change**; coluna e tabela vêm da migration `20261103000000_ai_generation_quota` (grupo 7 da `harden-public-endpoint-abuse`). Se a D2 cair no plano B, esta change passa a exigir migration nova.
- Custo: chamada real ao SDK só em teste manual com chave do usuário, nunca em CI.
