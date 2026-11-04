## Contexto verificado

- `ai-content.service.ts`: `MODEL = 'claude-opus-5'` literal, `max_tokens` 512, `findUnique({ where: { id } })` sem usuário,
  só aceita `status === 'APPROVED'`; `Product` **não tem dono**: é catálogo compartilhado (`suggestedByUserId` é só
  proveniência). Por isso "produto de B" só existe como produto não aprovado sugerido por B.
- `PlanAccessService` modela limites por colunas de `Plan` (`maxAffiliateLinksPerMonth`, `maxPublicationsPerMonth`) e
  `apiEnabled`; não há coluna de IA hoje. `PlanFeatureGuard` usa `hasApiAccess` (`apiEnabled`).
- Redis: `ioredis` é dependência, mas não há provider compartilhado; `health.service.ts` instancia ad hoc a partir de
  `REDIS_URL` (padrão `redis://localhost:6379`). `docs/REDIS_MODELING.md` define chaves `a:b:{id}:c` com TTL.
- `@Throttle` do Nest conta por IP por padrão; o repo muda o rastreador com subclasse de `ThrottlerGuard`
  (`ApiKeyThrottlerGuard.getTracker`). O `app.module.ts` explica que escapar de um throttler nomeado exige tratar os dois.

## Decisões

**D2 (decidida): a base da cota é o grupo 7 de `harden-public-endpoint-abuse`, aplicado ANTES desta change.** Ele
entrega `assertCanGenerateAi`, `recordAiGeneration`, a tabela `AiGeneration` (`id`, `userId`, `productId?`, `cached`,
`createdAt`), `Plan.maxAiGenerationsPerMonth`, a variável `AI_MAX_GENERATIONS_PER_MINUTE` e a migration já criada
`20261103000000_ai_generation_quota`. Esta change entra por cima só com cache, modelo menor e anti-injeção, **sem schema
próprio**. Decisão de guarda (do grupo 7): a rota **não** usa `PlanFeatureGuard` (`apiEnabled` bloquearia FREE e STARTER
e tornaria a cota FREE inalcançável); a checagem é `assertCanGenerateAi` (conta ativa + cota mensal + limite por minuto).
Alternativa rejeitada: reaproveitar `maxPublicationsPerMonth`/`apiEnabled` como cota de IA (unidades diferentes).
**Plano B** se o grupo 7 não estiver aplicado: parar e reacionar o `spec-writer`, não improvisar schema aqui.

**Limite por minuto: vem da base, sem `@Throttle` nesta change.** O grupo 7 conta linhas de `AiGeneration` dos últimos
60 s por `userId` (inclui `cached = true`), o que evita o balde por IP compartilhado entre contas. Esta change só precisa
gravar o cache hit com `cached = true` para ele contar no minuto.

**Cache.** Chave `ai:copy:{productId}:{updatedAtMs}` com TTL de 7 dias (D1); valor é o texto validado (String com `SET ... EX ttl`). O texto
vem só de dados do catálogo compartilhado, então compartilhar entre usuários não vaza dado por usuário; o acesso e a
cota são checados antes da leitura. Redis fora do ar: miss silencioso (o gasto continua limitado por cota e throttle,
que não dependem do cache). Cliente `ioredis` próprio do módulo, `lazyConnect` e `enableOfflineQueue: false`
(mesmo cuidado do throttler), URL de `REDIS_URL`. Documentar a chave em `docs/REDIS_MODELING.md`.

**Anti-injeção** (reduz risco, não elimina): system prompt constante; dados em bloco
`<produto>...</produto>` com instrução fixa de tratá-lo como dado; antes disso, remover caracteres de controle e
as sequências `<produto>`/`</produto>` do conteúdo (impede fechar o delimitador); limites iniciais: nome 200 e
descrição 1000 caracteres (valores de partida, ajustáveis na implementação com teste). Validação de saída: máximo 1200
caracteres; qualquer `https?://` ou token com domínio (`\b[\w-]+\.(com|net|org|br|...)\b`) que não ocorra no nome/descrição
do produto rejeita a geração. Sem links no texto é o comportamento já pedido no system prompt atual.

**Logs.** Nenhum `Logger` recebe prompt, facts, texto ou chave; erro do SDK vira log de tipo + status e a exceção ao
cliente é genérica (hoje já é `BadRequestException` com texto fixo).

**Env.** `AI_CONTENT_MODEL: z.string().min(1).default('claude-haiku-5-5')`; `ANTHROPIC_API_KEY` segue opcional.
Documentar em `.env.example` (três arquivos) e `docs/ENVIRONMENT_VARIABLES.md`.

## Critério mínimo de qualidade antes de trocar de modelo

Antes de o padrão virar `claude-haiku-5-5` em produção, o responsável roda manualmente (chave do usuário, nunca em CI)
10 produtos reais variados com o modelo atual e com o novo e confere, por produto: (1) até 4 frases e pt-BR; (2) usa só
fatos fornecidos (nenhum preço, desconto, nota ou estoque inventado); (3) sem markdown e sem link; (4) no máximo 2
emojis. Aprova se o novo modelo passa em 9 de 10 produtos nos 4 itens e não perde para o atual em mais de 1 produto; senão
o padrão do env permanece o modelo atual até ajustar o prompt. Como o modelo é variável de ambiente, o rollback é trocar
o valor, sem deploy de código. Os números 10 e 9/10 são um piso proposto, confirmável em D6.

## Decisões tomadas pelo usuário e pelo coordenador

- **D1 (decidida): TTL do cache = 7 dias**, por produto + versão (chave `ai:copy:{productId}:{updatedAtMs}`, TTL 604800 s).
- **D3 (decidida): cota mensal FREE 10 e todos os demais planos 100** (STARTER, PRO, BUSINESS, ENTERPRISE, inclusive
  ciclos anuais); **5 por minuto por usuário**. Os valores vêm de `Plan.maxAiGenerationsPerMonth` (seed/migration) e de
  `AI_MAX_GENERATIONS_PER_MINUTE`, nunca de constante em serviço. FREE tem cota pequena (não 0).
- **D5 (decidida): cache hit NÃO consome cota mensal, mas CONTA no limite por minuto.** Por isso `AiGeneration.cached`:
  o cache hit grava uma linha com `cached = true`; a cota mensal conta só `cached = false`, o minuto conta tudo.

## DECISÕES ABERTAS (confirmar com o usuário; não são fato)

- **D4. Elegibilidade do produto aprovado.** `Product` **não tem dono** (`suggestedByUserId` é só proveniência), então
  não há "produto do usuário" no catálogo. Regra adotada por padrão (isolamento A/B): produto `APPROVED` é elegível a
  qualquer usuário com cota; produto não aprovado sugerido por outro usuário dá 404 (também para o produto de um
  terceiro e para o do próprio sugeridor, pois só `APPROVED` gera). **Alternativa mais estrita registrada**: só produtos
  com link ou campanha do próprio usuário. Muda o que o teste A/B cobre; aguardando confirmação.
- **D6. Piso do critério de qualidade** (10 produtos, 9 de 10) acima, para trocar o padrão para `claude-haiku-5-5`.

## Riscos

- Sobreposição com `harden-public-endpoint-abuse` (mesmo arquivo `content-templates.controller.ts` e
  `plan-access.service.ts`): grupo 7 primeiro e já mesclado, para não gerar conflito.
- O filtro de links por domínio pode rejeitar texto legítimo que cite o nome de uma marca com ponto (ex.: `Mercado.com`);
  aceitável (400, o usuário tenta de novo), pois falha seguro.
- Haiku pode escrever pior; mitigado pelo critério acima e por rollback por env.
