---
name: ia-docs
description: Reúne fatos da documentação oficial do Gemini API (Google) sobre generateContent, modelos e IDs vigentes ou descontinuados, generationConfig (maxOutputTokens, thinking), finishReason, preço, tokens, context caching, limites por camada, erros e retry, safety settings, prompt injection e uso de dados (nível gratuito x pago). Usar ao mexer em `content/ai-content.service.ts`, nas variáveis `GEMINI_*` e `AI_*`, ao trocar de modelo, tratar erro do provedor ou escrever prompt com texto de usuário. Segurança geral e LGPD ficam em nestjs-seguranca-solid.
---

# ia-docs (Gemini API, só de fonte oficial)

Lido em 2026-12-04. `A` = https://aistudio.google.com (ai.google.dev/gemini-api/docs e ai.google.dev/api respondem 301 para cá).
A versão `.md` da página com `?generate-content=true` traz o texto de generateContent; sem o parâmetro vem a Interactions API.
O WebFetch devolve resumo de modelo, não HTML bruto. Leia só a referência da tarefa.

| Tarefa | Referência |
|---|---|
| Endpoint, corpo, systemInstruction, generationConfig, thinking, finishReason, IDs de modelo e descontinuados | references/api-generatecontent.md |
| Preço, contar tokens, usageMetadata, context caching, limites por camada, gratuito x pago | references/custo-limites.md |
| 400/403/404/429/500/503/504, corpo de erro, retry, timeout | references/erros-e-retry.md |
| Safety settings, bloqueios, prompt injection, treino com dados, retenção, termos | references/seguranca-privacidade.md |

## 9 armadilhas

1. `gemini-2.5-flash` está deprecado (baixa 2026-12-01) e a API roteia o pedido para `gemini-3.5-flash-lite`; este é Stable, sem baixa listada. `A/docs/deprecations`, `A/docs/models`. Observado no CI do SIL em 2026-12-04: chamar `gemini-2.5-flash` devolveu 404 "This model models/gemini-2.5-flash is no longer available to new users... use models/gemini-3.5-flash-lite"; não conte com o roteamento descrito na doc
2. `gemini-2.5-flash-lite` segue servido, mas só para quem já usou modelos 2.5; não dependa dele em conta nova. `A/docs/models`
3. Thinking conta em `maxOutputTokens`: no 3.5 flash-lite o padrão é `minimal` (não dá para desligar); se o teto estourar durante o raciocínio, `finishReason` é `MAX_TOKENS` e o texto pode vir vazio ou cortado, com thinking cobrado. `A/docs/thinking.md?generate-content=true`
4. Thinking é cobrado como saída e vem em `usageMetadata.thoughtsTokenCount`, fora de `candidatesTokenCount`. Somar só `candidatesTokenCount` subestima o custo. `A/docs/thinking.md?generate-content=true`
5. `temperature`, `topP` e `topK` são ignorados do Gemini 3.6 em diante (hoje só aviso em cabeçalho; a doc diz que virarão 400). `A/docs/text-generation.md?generate-content=true`
6. HTTP 200 não é sucesso: leia `promptFeedback.blockReason` (sem candidatos) e `candidates[0].finishReason` (`STOP` é o normal; `MAX_TOKENS`, `SAFETY`, `RECITATION` etc. não). `A/api-reference/generate-content`
7. Retry só em 429, 408 e 5xx, com backoff exponencial, jitter e limite; nunca em 400, 402 e 403. `A/docs/troubleshooting`
8. Nível gratuito: o conteúdo é usado para melhorar produtos e pode ter revisão humana; o pago não. Dado de cliente exige projeto com faturamento. `A/docs/terms`, `A/docs/pricing`
9. Prompt injection é comparada a SQL injection: a doc recomenda classificador, limite de taxa e ID por usuário, sem prometer defesa só por prompt. `A/docs/safety-guidance.md`

## No SIL (conferido em `packages/backend`, 2026-12-04)
- Único uso: `modules/content/ai-content.service.ts`, `callProvider`: `fetch` nativo em `.../v1beta/models/{model}:generateContent`, chave em `x-goog-api-key`, `AbortSignal.timeout(AI_TIMEOUT_MS)`, sem retry. Corpo: `systemInstruction`, `contents`, `generationConfig.maxOutputTokens`. Padrões do `env.schema.ts`: modelo `gemini-3.5-flash-lite`, `AI_MAX_TOKENS` 512, timeout 20000, cache 3600 s, 5 gerações/min.
- Já tratado (2026-12-04): só `finishReason` `STOP` conta como texto inteiro (outro valor gasta uma tentativa e, esgotadas, descarta a variação) e `thoughtsTokenCount` entra na saída do `AiGeneration`.
- Lacunas reais: `promptFeedback` não é lido (bloqueio sem candidato vira "resposta vazia"); só o status HTTP é logado (`gemini http 429`; o log mostra `err.name`), sem `error.status` nem `message`; 429/503 viram `provider_error` sem nova tentativa; `thinkingConfig` não é enviado e o teto de 512 inclui o raciocínio; `AI_COST_CEILING_CENTS` só existe no schema, nada o lê; `GEMINI_API_KEY` é opcional (sem chave, 400 genérico).
- Cota mensal e limite por minuto: `PlanAccessService.assertCanGenerateAi`. Tom vem de lista fechada (`AI_TONES`); o texto livre é nome e descrição do produto, cortados e passados por `sanitizeForPrompt`, dentro de `<produto>`; a saída passa por `validateGeneratedText` e pelo limite de caracteres do canal.
- Até 2 tentativas por variação e até 3 variações: no máximo 6 chamadas por pedido, todas cobradas.

## Não verificado
- RPM, TPM e RPD do `gemini-3.5-flash-lite` por camada (a página de limites só lista Batch); ver no AI Studio.
- Mínimo de tokens do cache implícito para flash-lite/3.5 e se `countTokens` é gratuito.
- Camada, projeto e faturamento reais da chave do SIL; prazo de retenção do log de abuso.
