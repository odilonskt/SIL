## 0. Pré-requisitos e decisões (spec-writer / usuário)

- [x] 0.1 Decididos (ver `design.md`): D1 TTL 7 dias, D3 cota FREE 10 / demais 100 e 5 por minuto, D5 cache hit não consome cota mas conta no minuto. **Ainda abertas para o usuário: D4 (elegibilidade do produto) e D6 (critério de qualidade).** Verificar com `grep -n "DECISÕES ABERTAS" -A8 openspec/changes/limitar-ia-conteudo/design.md` (restam só D4 e D6)
- [ ] 0.2 Confirmar que o grupo 7 de `harden-public-endpoint-abuse` já foi aplicado (existem `assertCanGenerateAi`, `recordAiGeneration` e `AiGeneration` com `cached`); senão, parar e acionar o `spec-writer` (plano B da D2). Verificar com `grep -n "assertCanGenerateAi" packages/backend/src/modules/shared/plan-access/plan-access.service.ts`
- [ ] 0.3 Validar a change. Verificar com `openspec validate limitar-ia-conteudo --strict`

## 1. Testes vermelhos (agente: backend)

- [ ] 1.1 Em `ai-content.service.spec.ts` (criar; SDK `@anthropic-ai/sdk`, Redis, Prisma e `PlanAccessService` simulados): cota/conta negada não chama SDK nem Redis; produto `PENDING` sugerido por B dá 404 para A; segunda chamada igual é cache hit (SDK 1 vez, TTL 604800, grava `AiGeneration` com `cached = true`, que não conta na cota e conta no minuto); `updatedAt` novo gera chave nova; Redis lançando erro vira miss; modelo padrão `claude-haiku-5-5` com `max_tokens` 512 e modelo vindo de config; sem chave dá 400; nome malicioso não muda `system` e não fecha o delimitador; saída com URL nova dá 400 sem cache nem cota; descrição acima do limite é truncada; erro do SDK com chave e nome no texto não aparece em `Logger` nem na resposta. Verificar com `yarn --cwd packages/backend test ai-content` (casos novos falham)
- [ ] 1.2 Em `content-templates.controller.spec.ts`: o handler `generateAiCopy` continua passando `user.userId` ao serviço e não usa `PlanFeatureGuard` (já coberto pelo grupo 7; só não regredir). Verificar com `yarn --cwd packages/backend test content-templates`
- [ ] 1.3 Em `env.schema` (spec existente ou novo ao lado): `AI_CONTENT_MODEL` ausente vira `claude-haiku-5-5`; vazia é inválida; env sem `ANTHROPIC_API_KEY` é válido. Verificar com `yarn --cwd packages/backend test env.schema`

## 2. Implementação (agente: backend)

- [ ] 2.1 `env.schema.ts`: `AI_CONTENT_MODEL` (Zod) e documentar em `packages/backend/.env.example`, `packages/backend/.env.docker.example`, `.env.example` da raiz e `docs/ENVIRONMENT_VARIABLES.md`. Verificar com `yarn --cwd packages/backend test env.schema && yarn --cwd packages/backend type-check`
- [ ] 2.2 `AiContentService.generatePersuasiveCopy(userId, productId)`: checagem de plano/cota via `PlanAccessService` antes de tudo; busca do produto `APPROVED`; cache `ai:copy:{productId}:{updatedAtMs}` (cliente `ioredis` do módulo, falha vira miss); TTL de 7 dias e gravação de `AiGeneration` com `cached = true` no cache hit; prompt com system constante e bloco delimitado sanitizado; validação de saída; sem schema novo; logs sem conteúdo. Verificar com `yarn --cwd packages/backend test ai-content`
- [ ] 2.3 `ContentModule`: importar o necessário para o cliente de cache; sem `@Throttle` novo (limite por minuto é do grupo 7). Verificar com `yarn --cwd packages/backend test content-templates && yarn --cwd packages/backend type-check`
- [ ] 2.4 Documentar a chave `ai:copy:{productId}:{updatedAtMs}` em `docs/REDIS_MODELING.md`. Verificar com `grep -n "ai:copy" docs/REDIS_MODELING.md`
- [ ] 2.5 Fechamento do grupo. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check && yarn --cwd packages/backend build` (nunca `yarn lint`, que reescreve arquivos)

## 3. Qualidade do modelo (usuário, manual; agente: nenhum)

- [ ] 3.1 Rodar o critério de `design.md` (10 produtos, atual vs `claude-haiku-5-5`) com chave do usuário em ambiente de teste e registrar o resultado na PR; se reprovar, manter o modelo atual em `AI_CONTENT_MODEL`. Verificar com o registro do resultado na descrição da PR

## 4. Workflow follow-up (agentes: qa, reviewer, security, devops)

- [ ] 4.1 `qa`: pela API real (sem chamar a Anthropic de verdade em CI): usuário A não gera para produto pendente de B (404); segunda chamada igual não chama o SDK; FREE gera 10 e recebe 403 na 11ª; 6ª chamada no minuto dá 429 (inclusive se for cache hit) e outro usuário no mesmo IP não; cache hit não incrementa a cota; nome malicioso não vira link no texto; grep nos logs do container não acha prompt nem chave. Verificar com `gh issue list --state open --search "[qa] limitar-ia-conteudo"` vazio
- [ ] 4.2 `reviewer` e `security` (tocam custo, dados por usuário e prompt injection), depois `devops` (variável nova `AI_CONTENT_MODEL`, Redis obrigatório) e só então `openspec archive` após a revisão
