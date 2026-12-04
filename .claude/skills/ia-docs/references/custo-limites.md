# Custo, tokens, caching e limites (lido em 2026-12-04)

`A` = https://aistudio.google.com . US$ por milhão de tokens (MTok).

## Preço do gemini-3.5-flash-lite (A/docs/pricing)
| Camada | Entrada | Saída (inclui thinking) | Cache (leitura) |
|---|---|---|---|
| Gratuito | grátis | grátis | indisponível |
| Pago Standard | 0,30 | 2,50 | 0,03 + 1,00/MTok/hora de armazenamento |
| Batch / Flex | 0,15 | 1,25 | 0,015 / 0,02 |
| Priority | 0,54 | 4,50 | 0,05 |
- Thinking é cobrado à taxa de saída. Outros: 3.1 flash-lite 0,25 / 1,50; 2.5 flash-lite 0,10 / 0,40.
- Grounding com Google Search: 5.000 pedidos/mês grátis (compartilhado Gemini 3+), depois US$ 14 por 1.000.
- "Usado para melhorar nossos produtos": sim no gratuito, não no pago.

## Contar tokens
- `countTokens` devolve só os tokens de entrada; `systemInstruction` e definições de ferramenta contam como entrada. Um token ~ 4 caracteres (`A/docs/tokens.md`).
- `usageMetadata` (`A/api-reference/generate-content`): `promptTokenCount` (inclui cache), `cachedContentTokenCount`, `candidatesTokenCount`, `thoughtsTokenCount`, `toolUsePromptTokenCount`, `totalTokenCount` (soma de todos).
- Saída faturável = `candidatesTokenCount` + `thoughtsTokenCount`.

## Context caching (A/docs/caching.md?generate-content=true)
- Implícito: ligado por padrão no 2.5 em diante, oportunista, sem garantia de economia nem custo de armazenamento; até 24 h em RAM. Mínimo 4.096 tokens nos modelos listados (Gemini 4, 3.8 e 3.6 flash, 3.1 pro); 2.048 nos 2.5.
- Explícito (`caches.create`, `cachedContent`): TTL padrão 1 hora, sem limites mín/máx, cobra armazenamento por token e tempo.
- Acerto: `usageMetadata.cachedContentTokenCount`. Tokens em cache contam 1:1 no TPM.
- O prompt do SIL é curto (nome até 500 e descrição até 2000 caracteres): fica abaixo dos mínimos listados, então não se espera economia.

## Limites (A/docs/rate-limits)
- Medidos em RPM, TPM e RPD por projeto, não por chave; estourar um já dá 429. RPD zera à meia-noite do Pacífico. "Limites não são garantidos."
- Camadas: Gratuito; Tier 1 (faturamento ativo; teto US$ 250; gasto US$ 10 por 10 min); Tier 2 (US$ 100 pagos e 3 dias; teto US$ 2.000; US$ 200 por 10 min); Tier 3 (US$ 1.000 e 30 dias; US$ 200 por 10 min). Gasto acima do limite de 10 min dá 429 `RESOURCE_EXHAUSTED`.
- Batch enfileirado do 3.5 flash-lite: 10 milhões (Tier 1), 500 milhões (Tier 2), 1 bilhão (Tier 3).

## Não verificado
- RPM, TPM e RPD do 3.5 flash-lite no gratuito e por camada (a página não lista; ver aistudio.google.com/rate-limit).
- Se `countTokens` é gratuito e seu limite; mínimo de cache implícito para flash-lite/3.5.
- Camada do projeto do SIL.
