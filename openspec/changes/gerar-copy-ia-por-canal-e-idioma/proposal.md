## Why

`AiContentService.generatePersuasiveCopy(userId, productId)` (`packages/backend/src/modules/content/ai-content.service.ts`)
é hoje um endpoint isolado: um único método que gera texto genérico em pt-BR, sem canal, sem idioma, sem validação
contra os fatos do produto e sem nenhum outro módulo chamando-o (verificado: `grep` por `AiContentService` em
`packages/` só encontra o próprio módulo `content` e o teste). Para virar ferramenta do fluxo de automação (produto →
texto → aprovação → publicação), a geração precisa respeitar canal/idioma, nunca inventar fato, e entrar em
`CampaignsService.runOnce` com revisão humana no modo semiautomático.

**Decisão do dono já tomada, não reabrir**: `Plan.maxAiGenerationsPerMonth` (`schema.prisma:339`) já existe com seed
real por tier e já é a cota mensal de IA por plano (consumida por `PlanAccessService.assertCanGenerateAi`). A
"decisão do dono: quais planos têm IA e a cota mensal de cada um" citada na issue `#99` **já está respondida** por
essa coluna + seed — esta change reusa, não reabre.

**Dependência com trabalho em andamento**: a change `limitar-ia-conteudo` (issue `#275`, ainda não implementada no
código — `ai-content.service.ts` continua com `MODEL = 'claude-opus-5'` fixo e sem cache) já cobre, para o endpoint
atual de geração única, cache Redis, modelo configurável (`AI_CONTENT_MODEL`), limite por minuto e uma primeira
blindagem contra prompt injection. Esta change **não duplica** esse trabalho: ela estende o mesmo arquivo para gerar
por canal/idioma/variações e plugar no fluxo de campanha, e ajusta a configuração de modelo/timeout/`max_tokens`/teto
de custo pedida pela issue `#99` em cima do que `limitar-ia-conteudo` define (ver `design.md`).

## What Changes

1. **Geração por canal e idioma**: entrada `{ productId, channel, locale, tone?, variations }` (1 a 3 variações). O
   limite de caracteres e o formato por canal vêm da tabela criada em `validar-templates-de-conteudo` (D3 do seu
   `design.md`) — **não duplicada aqui**. `locale` é um dos 7 idiomas do produto (`ar, en, es, ja, ko, pt, zh`). Saída:
   lista de variações, nunca publicação direta.
2. **Sem fato inventado**: todo número, moeda e porcentagem na saída precisa existir nos fatos do produto; link só o
   afiliado gerado pelo sistema; sem markdown nem entidades. Falha na validação descarta a variação e tenta de novo
   **no máximo uma vez**; na segunda falha, erro claro — nunca publica variação não validada.
3. **Entrada não confiável**: nome e descrição do produto entram no prompt delimitados como dado (reaproveitando o
   padrão de delimitador + sanitização de `limitar-ia-conteudo`), nunca como instrução; teste de resistência a
   injeção de prompt embutida na descrição.
4. **Plano, cota e custo**: `PlanAccessService.assertCanGenerateAi` (já existe, cota via `maxAiGenerationsPerMonth`)
   + throttle por usuário em Redis (grupo já coberto por `limitar-ia-conteudo`) + `max_tokens`, timeout e teto de
   custo configuráveis via `env.schema.ts` (valor atual como padrão) + registro de uso (tokens de entrada e saída,
   canal, resultado) em `AiGeneration` (campos novos) para custo e auditoria.
5. **No fluxo de campanha**: nova estratégia de conteúdo `AI` opcional na campanha (`Campaign.contentStrategy`, novo
   campo, `TEMPLATE` por padrão). Em `SEMI_AUTOMATIC`, o texto gerado cria o `SalesPost` em rascunho para aprovação
   humana; em `AUTOMATIC`, só publica texto de IA se o usuário ativou um opt-in explícito **e** a validação do item 2
   passou. Publicação sujeita aos mesmos limites de cadência/quota/plano de qualquer post (`#63`, `#68`); o texto
   gerado fica salvo em `SalesPost.message` para auditoria, como qualquer post.
6. **Falha e indisponibilidade**: sem `ANTHROPIC_API_KEY` ou com timeout/erro do provedor, a campanha cai no template
   normal (`Campaign.templateId`, que continua obrigatório mesmo em estratégia `AI` — é o fallback) em vez de parar o
   job; corpo de erro do provedor nunca é repassado ao usuário.

### Fora de escopo

UI ("Gerar com IA", lista de variações, regenerar, editar) — issue `[frontend]` futura; geração de imagem ou vídeo;
qualquer texto que simule avaliação, depoimento ou escassez falsa (regra do repo: nunca construir isso, mesmo que a
IA "sugira").

## Capabilities

### New Capabilities

- `ai-sales-copy-generation`: geração de texto por canal/idioma/variações, validação contra fatos do produto, e
  integração com a estratégia de conteúdo `AI` da campanha.

## Impact

- Backend: `packages/backend/src/modules/content/ai-content.service.ts`,
  `content-templates.controller.ts`, `content.module.ts`, DTOs novos (`generate-ai-copy.dto.ts` ganha `channel`,
  `locale`, `tone?`, `variations`).
- **Toca `PlanAccessService`** (compartilhado e sensível): reusa `assertCanGenerateAi`/`recordAiGeneration`
  existentes, estende `AiGeneration` com colunas de uso (tokens, canal, resultado) — aditivo, sem alterar a lógica de
  cota existente.
- **Toca o fluxo de campanha**: `CampaignsService.runOnce` (`packages/backend/src/modules/campaigns/campaigns.service.ts`)
  ganha um ramo novo para `contentStrategy = AI`, com fallback para o template normal — tem specs existentes
  (`campaigns.service.spec.ts`) que não podem regredir no caminho `TEMPLATE` (comportamento atual).
- Schema/migration: `Campaign.contentStrategy` (enum `TEMPLATE | AI`, padrão `TEMPLATE`),
  `Campaign.aiAutoPublishOptIn Boolean` (padrão `false`), `Campaign.aiLocale`/`aiTone` opcionais; `AiGeneration` ganha
  `inputTokens Int?`, `outputTokens Int?`, `channel SocialPlatform?`, `result String?` (ex.: `success`,
  `validation_failed`, `provider_error`).
- Env: `AI_MAX_TOKENS`, `AI_TIMEOUT_MS`, `AI_COST_CEILING_CENTS` (nomes a confirmar com `env.schema.ts` existente e
  com o que `limitar-ia-conteudo` já declarar como `AI_CONTENT_MODEL`/`AI_MAX_GENERATIONS_PER_MINUTE` — não duplicar
  nome de variável).

## Dependências

- `validar-templates-de-conteudo`: fornece a tabela de limite de caracteres por canal e a renderização/escape
  reaproveitados aqui. Esta change não funciona sem ela.
- `limitar-ia-conteudo` (issue `#275`, ainda não implementada): fornece cache, `AI_CONTENT_MODEL`, limite por minuto e
  a primeira blindagem de prompt injection para `ai-content.service.ts`. Recomenda-se aplicar `limitar-ia-conteudo`
  **antes** desta change, para não editar o mesmo arquivo em paralelo com dois contratos de saída diferentes (hoje
  `{ content }`; depois da geração por canal, uma lista de variações). Se for aplicada depois, esta change absorve o
  trabalho de cache/modelo/injeção que `limitar-ia-conteudo` ainda não tiver coberto.
- Issues: `#59` (timeout em chamadas externas), `#63` (quota de plano atômica), `#68` (cadência mínima por canal),
  `#72` (escape por canal, aplicado pelo publisher sobre o texto gerado).
