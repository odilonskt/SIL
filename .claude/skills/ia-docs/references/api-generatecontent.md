# generateContent, generationConfig, finishReason e modelos (lido em 2026-12-04)

`A` = https://aistudio.google.com . Páginas `.md?generate-content=true` são a versão generateContent.

## Endpoint e corpo
- `POST /v1beta/models/{model}:generateContent` (`A/api-reference/generate-content`). Chave no cabeçalho `x-goog-api-key` (`A/docs/text-generation.md?generate-content=true`).
- Corpo: `contents`, `systemInstruction` (`{parts:[{text}]}`; o exemplo REST escreve `system_instruction`, o de Apps Script `systemInstruction`), `generationConfig`, `safetySettings`. Texto em `candidates[0].content.parts[].text` (mesma página).
- `Part` traz um campo de dado: `text`, `inlineData`, `functionCall`...; com thinking ligado, partes de resumo têm `thought: true` (`A/api-reference/generate-content`).

## generationConfig
- `maxOutputTokens`: teto por candidato; padrão depende do modelo. Inclui os tokens de thinking.
- `temperature` 0,0 a 2,0, ignorada no Gemini 3.6 em diante (idem `topP`, `topK`): hoje só aviso em cabeçalho, depois 400 (`A/docs/text-generation.md?generate-content=true`).
- `responseMimeType`: `text/plain` (padrão), `application/json`, `text/x.enum`. A página de structured output usa `responseJsonSchema` nos SDKs e `responseFormat.text.schema` com `mimeType: "APPLICATION_JSON"` em REST; `responseSchema` não aparece lá. Garante JSON sintático, não valores corretos; schema complexo dá 400 (`A/docs/structured-output.md?generate-content=true`).
- `thinkingConfig`: `thinkingLevel` (`MINIMAL`, `LOW`, `MEDIUM`, `HIGH`, `XHIGH`; padrão depende do modelo), `thinkingBudget` (série 2.5; junto com `thinkingLevel` dá 400 no Gemini 4), `includeThoughts`.
  3.5 flash-lite e 3.1 flash-lite: padrão `minimal`, aceitam `minimal` a `high`; no Gemini 3 não há "desligar" (`minimal` "provavelmente não pensa"). 2.5 flash-lite: `thinkingBudget: 0` desliga (`A/docs/thinking.md?generate-content=true`).

## finishReason e blockReason (`A/api-reference/generate-content`)
| Valor | Significa |
|---|---|
| STOP | parada natural ou stop sequence |
| MAX_TOKENS | bateu `maxOutputTokens` (com thinking, pode vir texto vazio) |
| SAFETY | bloqueio de segurança; ver `safetyRatings` |
| RECITATION | possível cópia de material protegido |
| LANGUAGE, OTHER, BLOCKLIST, PROHIBITED_CONTENT, SPII | idioma não suportado, desconhecido, termo proibido, conteúdo proibido, dado pessoal sensível |
| MALFORMED_FUNCTION_CALL, MALFORMED_RESPONSE e outros | saída malformada ou de ferramenta |

`promptFeedback.blockReason`: `SAFETY`, `OTHER`, `BLOCKLIST`, `PROHIBITED_CONTENT`, `IMAGE_SAFETY`; vem quando o prompt foi barrado e não há candidatos.

## Modelos (A/docs/models, A/docs/deprecations)
- Vigentes de texto: `gemini-3.5-flash-lite` (Stable, sem baixa), `gemini-3.1-flash-lite` (Stable, baixa 2027-05-07, troca `gemini-3.5-flash-lite`), `gemini-3.6-flash`, `gemini-3.8-flash` (Stable), `gemini-4-carbon/neon/hydrogen`.
- `gemini-2.5-flash`: Deprecated, baixa 2026-12-01; a API roteia para `gemini-3.5-flash-lite`; some do AI Studio. `gemini-2.5-pro` idem, para `gemini-3.8-flash`. Datas de baixa são "o mais cedo possível".
- `gemini-2.5-flash-lite`: não deprecado, mas só para quem já usou 2.5. Fora do ar: `gemini-2.0-flash*` (baixa 2026-06-01) e `gemini-3.1-flash-lite-preview`.
- A página de modelos não lista limites de tokens do 3.5 flash-lite.

## Não verificado
- (Resolvido pelo CI do SIL em 2026-12-04) A API devolve 404 com "This model models/gemini-2.5-flash is no longer available to new users" para conta nova; a doc diz só "acesso limitado a quem já usou 2.5".
- Contexto e saída máxima do `gemini-3.5-flash-lite`; tabela de campos de `GenerateContentRequest` (a página saiu truncada em 100 mil caracteres).
