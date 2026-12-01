---
name: ia-docs
description: Reúne fatos da documentação oficial da Anthropic (Claude API) e do SDK `@anthropic-ai/sdk` 0.137 sobre Messages API, modelos e IDs, parâmetros (max_tokens, stop_reason, thinking), streaming, tool use, prompt caching e preço, limites de taxa, contagem de tokens, erros e retry (429, 529), retenção de dados e segurança contra prompt injection. Usar ao mexer em `content/ai-content.service.ts`, nas variáveis `AI_*`, ao trocar de modelo, subir o SDK, tratar erro do provedor, escrever prompt com texto de usuário ou dar ferramenta a um modelo. Segurança geral e LGPD ficam em nestjs-seguranca-solid.
---

# ia-docs (Claude API + SDK 0.137, só de fonte oficial)

Lido em 2026-11-30. `D` = https://platform.claude.com/docs/en (docs.claude.com redireciona para cá). O WebFetch devolve resumo
de modelo, não HTML bruto. Leia só a referência da tarefa; cada arquivo traz URLs e "Não verificado".

| Tarefa | Referência |
|---|---|
| Modelo e ID, parâmetros, thinking, stop_reason, streaming, tool use, o que o SDK 0.137 expõe | references/api-mensagens-e-ferramentas.md |
| Preço, prompt caching, contar tokens, limites de taxa, teto de gasto | references/custo-cache-limites.md |
| 400/401/429/500/529, retry, timeout, erro no stream, classes do SDK 0.137 | references/erros-e-retry.md |
| Prompt injection, saída não confiável, ferramenta, retenção e dado pessoal, política de uso | references/seguranca-prompt-injection.md |

## 10 armadilhas

1. `claude-haiku-5-5` é ID fixo, sem data e sem alias (lançado 2026-10-07; baixa não antes de 2027-10-07). `D/models/haiku-5-5/overview`
2. Haiku 5.5 liga thinking adaptativo por padrão e thinking conta em `max_tokens`: com `max_tokens` pequeno a resposta pode parar em `max_tokens` depois do bloco `thinking` e sem texto. `thinking: {type:"disabled"}` vale com effort até `high`. `D/models/haiku-5-5/migration-guide`
3. Haiku 5.5: omita `temperature`, `top_p`, `top_k`; assistant prefill dá 400; `thinking` com `enabled`+`budget_tokens` dá 400. `D/models/haiku-5-5/migration-guide`
4. Escolha o bloco por `type`, nunca por posição, e leia `stop_reason`: `max_tokens` é truncado, `refusal` vem com HTTP 200 e o Haiku 5.5 não tem fallback no servidor. `D/build-with-claude/handling-stop-reasons`
5. Preço do Haiku 5.5 depende do prompt: até 100.000 tokens US$ 0,10 / 0,50 por MTok (entrada/saída), acima US$ 0,50 / 2,50; tokenizer dá ~30% mais tokens que o Haiku 4.5. `D/about-claude/pricing`
6. Cache de prompt só começa em 512 tokens no Haiku 5.5; abaixo disso não dá erro e não cacheia (`cache_*_input_tokens` = 0). Mudar `system` ou `tools` invalida o prefixo. `D/build-with-claude/prompt-caching`
7. 429 do teto mensal (`enforced_spend_limit_reached`) não traz `retry-after` e retentar falha até o mês virar; teto próprio da organização vira 400, não 429. `D/api/rate-limits`
8. O SDK retenta 2 vezes (408, 409, 429, 5xx, conexão) e segue `x-should-retry` e `retry-after`; erro dentro de stream não é retentado. `D/api/errors`
9. O 0.137 é pré-1.0: sem classes estáticas `OverloadedError` nem `EnforcedSpendLimitReachedError` (a doc atual descreve o SDK 1.x, última 1.15.0 em 2026-11-30). 529 chega como `InternalServerError`; teste `err.status`/`err.type`. `D/cli-sdks-libraries/sdks/typescript`
10. Delimitar texto de usuário em tag não basta: a doc manda pôr conteúdo não confiável em `tool_result` ou JSON, declarar a política no system prompt, dar o menor privilégio e validar a saída; OWASP LLM01, LLM05, LLM06. `D/test-and-evaluate/strengthen-guardrails/mitigate-jailbreaks`

## No SIL (conferido em `packages/backend`, 2026-11-30)
- Único uso do SDK: `modules/content/ai-content.service.ts` (endpoint em `content-templates.controller.ts`). `@anthropic-ai/sdk` instalado: 0.137.0 (lock). Sem streaming, tools, `cache_control`, thinking nem effort.
- Cliente criado sob demanda: `new Anthropic({ apiKey, timeout: AI_TIMEOUT_MS, maxRetries: 0 })`. Sem `ANTHROPIC_API_KEY` lança 400 genérico.
- `messages.create({ model: AI_CONTENT_MODEL, max_tokens: AI_MAX_TOKENS, system, messages })`. Padrões do `env.schema.ts`: modelo `claude-haiku-5-5` (ID confirmado pela doc e pelo tipo `Model` do 0.137), `AI_MAX_TOKENS` 512 (1 a 8192), `AI_TIMEOUT_MS` 20000, `AI_CACHE_TTL_SECONDS` 3600, `AI_MAX_GENERATIONS_PER_MINUTE` 5.
- Lacunas: não lê `stop_reason` (texto cortado em `max_tokens` pode passar na validação; `refusal` vira "resposta vazia" e `provider_error`); com `max_tokens` 512 e thinking ligado o risco da armadilha 2 é real e sem medição; `AI_COST_CEILING_CENTS` só existe no schema, nada o lê, então não há teto de custo em dinheiro (só cota mensal do plano e limite por minuto em `PlanAccessService.assertCanGenerateAi`).
- Até 2 tentativas por variação e até 3 variações: no máximo 6 chamadas por pedido; cada tentativa reprovada custa tokens. O cache do SIL (Redis, chave por userId, produto, `updatedAt` e parâmetros) não é o prompt caching da Anthropic.
- Vai para o modelo: nome do produto (corta 500 caracteres), descrição (corta 2000), preço, preço original, link curto de afiliado, canal, idioma e tom (DTO 100 caracteres). Não vai userId, e-mail nem nome do usuário. Nome e descrição são texto livre e o código não filtra dado pessoal que o autor escreva ali.
- `sanitizeForPrompt` tira caracteres de controle e as tags `<produto>`, em uma passada só: `'<prod</produto>uto>'` vira `<produto>` (conferido com `node`). O delimitador pode ser reconstruído; o dano é limitado porque a saída passa por `validateGeneratedText` (sem markdown/HTML, só o link de afiliado, números só dos fatos) e por limite de caracteres do canal, e o serviço nunca publica nem dá ferramenta ao modelo.
- Registro: `AiGeneration` guarda tokens, canal e resultado; sem prompt nem texto gerado.

## Não verificado
- Se `claude-haiku-5-5` com `max_tokens` 512 e thinking padrão trunca na prática (não chamamos a API).
- Formato do link curto de afiliado e se ele identifica o usuário.
- Retenção de 30 dias da Anthropic vale para a conta/organização do SIL (depende de contrato; ZDR não confirmado).
- Divergência: a página de dados diz que o conteúdo "não é retido por padrão" (exceto Covered Models), e o artigo de privacidade diz 30 dias; ver references/seguranca-prompt-injection.md.
