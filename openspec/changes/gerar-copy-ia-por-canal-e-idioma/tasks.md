## 0. Pré-requisito (spec-writer / usuário)

- [x] 0.1 Confirmar se `limitar-ia-conteudo` (issue `#275`) já foi implementada (cache, `AI_CONTENT_MODEL`, anti-
  injeção) antes de começar este grupo 1; se não, este grupo 1 absorve esse trabalho básico primeiro, para não editar
  `ai-content.service.ts` duas vezes em paralelo com contratos de saída diferentes. Verificar com
  `grep -n "AI_CONTENT_MODEL" packages/backend/src/config/env.schema.ts`

## 1. Schema e configuração (agente: backend)

- [x] 1.1 `schema.prisma`: `Campaign.contentStrategy` (enum `ContentStrategy { TEMPLATE AI }`, padrão `TEMPLATE`),
  `Campaign.aiAutoPublishOptIn Boolean @default(false)`, `Campaign.aiLocale String?`, `Campaign.aiTone String?`;
  `AiGeneration` ganha `inputTokens Int?`, `outputTokens Int?`, `channel SocialPlatform?`, `result String?`. Gerar
  migration. Verificar com `yarn --cwd packages/backend prisma:generate && yarn db:migrate`
- [x] 1.2 `env.schema.ts`: `max_tokens`, timeout e teto de custo configuráveis (nomes alinhados com o que
  `limitar-ia-conteudo` já tiver declarado — não duplicar `AI_CONTENT_MODEL`; adicionar só o que faltar, ex.
  `AI_MAX_TOKENS`, `AI_TIMEOUT_MS`, `AI_COST_CEILING_CENTS`), com o valor atual (512 tokens, 20000 ms) como padrão.
  Documentar em `.env.example` (3 arquivos) e `docs/ENVIRONMENT_VARIABLES.md`. Verificar com
  `yarn --cwd packages/backend test env.schema`

## 2. Testes vermelhos (agente: backend)

- [x] 2.1 `ai-content.service.spec.ts`: entrada `{ productId, channel, locale, tone?, variations }`; saída por canal
  respeita o limite/formato da tabela de `validar-templates-de-conteudo` (reaproveitada, não recriada); saída nos 7
  idiomas (prompt mockado verificando o pedido de idioma); número/moeda/porcentagem fora dos fatos rejeita a
  variação; link que não é o afiliado rejeita; descrição com instrução embutida não muda o comportamento nem vaza o
  `system prompt`; falha de validação regenera uma vez e, na segunda falha, erro claro sem publicar; cota/plano via
  `PlanAccessService` mockado (403/429 sem chamar o provedor); uso gravado com tokens/canal/resultado. Verificar com
  `yarn --cwd packages/backend test ai-content` (casos novos falham)
- [ ] 2.2 `campaigns.service.spec.ts`: `runOnce` com `contentStrategy = AI` em `SEMI_AUTOMATIC` cria `SalesPost`
  `DRAFT` com o texto de IA; em `AUTOMATIC` sem `aiAutoPublishOptIn` publica com o template normal; em `AUTOMATIC` com
  opt-in e validação ok publica o texto de IA; sem `ANTHROPIC_API_KEY` ou com timeout do provedor cai no template
  normal sem derrubar o job; `contentStrategy = TEMPLATE` (padrão) não muda o comportamento atual (specs existentes
  continuam passando). Verificar com `yarn --cwd packages/backend test campaigns.service`
- [x] 2.3 DTO `GenerateAiCopyDto`: `channel` (enum `SocialPlatform`), `locale` (enum dos 7 idiomas), `tone?`,
  `variations` (1 a 3, `@IsInt`, `@Min(1)`, `@Max(3)`). Verificar com `yarn --cwd packages/backend test generate-ai-copy`

## 3. Implementação (agente: backend)

- [x] 3.1 `AiContentService`: assinatura nova do método, prompt com delimitador `<produto>...</produto>` e sanitização
  (reaproveitando o padrão de `limitar-ia-conteudo` se já existir), instrução de idioma/canal/tom/formato,
  `max_tokens`/timeout/modelo de `env.schema.ts`. Verificar com `yarn --cwd packages/backend test ai-content`
- [x] 3.2 Validador de saída: extração de número/moeda/porcentagem e comparação com os fatos; checagem de URL única
  (link afiliado); checagem de ausência de markdown/entidades; fluxo de uma regeneração por variação reprovada.
  Verificar com `yarn --cwd packages/backend test ai-content`
- [x] 3.3 `PlanAccessService`/`AiGeneration`: gravar tokens de entrada/saída, canal e resultado por geração aceita;
  sem alterar a lógica de cota existente (`assertCanGenerateAi`). Verificar com
  `yarn --cwd packages/backend test plan-access`
- [ ] 3.4 `CampaignsService.runOnce`: ramo para `contentStrategy = AI` — chama a geração, aplica a regra de opt-in por
  `approvalMode`, cai no template normal em qualquer falha (sem chave, timeout, erro do provedor, todas as variações
  descartadas), nunca repassa corpo de erro do provedor. Verificar com `yarn --cwd packages/backend test campaigns.service`
- [x] 3.5 `content-templates.controller.ts` (ou novo controller de IA): endpoint recebe `channel`/`locale`/`tone?`/
  `variations`, devolve a lista de variações. Verificar com `yarn --cwd packages/backend test content-templates.controller`
- [ ] 3.6 Fechamento do grupo. Verificar com
  `yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend build`
  (nunca `yarn lint`, que reescreve arquivos)

## 4. Workflow follow-up (agentes: qa, reviewer, security, devops)

- [ ] 4.1 `qa` (sem chamar a Anthropic de verdade em CI): geração por canal respeita limite e formato; 7 idiomas;
  fato inventado é rejeitado; link que não é o afiliado é rejeitado; injeção de prompt não muda comportamento nem
  vaza o system prompt; `SEMI_AUTOMATIC` cria rascunho; `AUTOMATIC` sem opt-in não publica IA; sem chave ou com
  timeout cai no template sem derrubar o job; uso é gravado com tokens/canal/resultado, escopado por usuário.
  Verificar com `gh issue list --state open --search "[qa] gerar-copy-ia-por-canal-e-idioma"` vazio
- [ ] 4.2 `reviewer` e `security` (toca custo, `PlanAccessService` e fluxo de campanha com specs existentes), depois
  `devops` (variáveis de env novas), e só então `openspec archive` após a revisão.
