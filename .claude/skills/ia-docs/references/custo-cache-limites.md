# Custo, prompt caching, contagem de tokens e limites (lido em 2026-11-30)

`D` = https://platform.claude.com/docs/en . Valores em US$ por milhão de tokens (MTok).

## Preço (D/about-claude/pricing)
| Modelo | Entrada | Escrita cache 5m | Escrita cache 1h | Leitura cache | Saída |
|---|---|---|---|---|---|
| Haiku 5.5, prompt até 100.000 tokens | 0,10 | 0,125 | 0,20 | 0,01 | 0,50 |
| Haiku 5.5, prompt acima de 100.000 | 0,50 | 0,625 | 1,00 | 0,05 | 2,50 |
| Haiku 4.5 | 1 | 1,25 | 2 | 0,10 | 5 |
| Sonnet 5.5 | 2 | 2,50 | 4 | 0,10 | 10 |
- O "From" na tabela de modelos do Haiku 5.5 significa o preço da faixa até 100.000 tokens. O tamanho do prompt conta todas as
  entradas, inclusive leitura e escrita de cache; cada requisição é cobrada sozinha.
- Batch API: 50% de desconto (Haiku 5.5 até 100k: 0,05 / 0,25). `inference_geo: "us"` multiplica por 1,1 (Claude 4.6 em diante).
- Tokenizer do Claude 4.7 em diante gera ~30% mais tokens para o mesmo texto: não reuse estimativas do Haiku 4.5.
- Não há plano gratuito na API; compra mínima de créditos US$ 5.

## Prompt caching (D/build-with-claude/prompt-caching)
- `cache_control: {"type":"ephemeral"}` no topo (automático, usa 1 dos 4 pontos) ou em blocos (até 4 pontos por requisição; passar de 4 dá 400).
  TTL padrão 5 minutos, renovado a cada uso; `ttl: "1h"` custa 2x na escrita. Ordem do prefixo: `tools`, `system`, `messages`.
- Mínimo cacheável: 512 tokens no Haiku 5.5, Sonnet 5.5 e Opus 5.5; 1.024 no Sonnet 5 e Sonnet 4.6; 4.096 no Haiku 4.5.
  Abaixo do mínimo, sem erro e sem cache.
- Multiplicadores: escrita 5m 1,25x, escrita 1h 2x, leitura 0,1x (0,05x no Opus 5.5 e Sonnet 5.5). Compensa após 1 leitura (5m)
  ou 2 leituras (1h).
- Invalidam: mudar `tools`; mudar `system`; mudar `tool_choice`, imagens, thinking ou effort (afeta `messages`).
- `usage`: `cache_creation_input_tokens`, `cache_read_input_tokens`, `input_tokens` (só o que vem depois do último ponto).
  Entrada total = soma dos três. Os dois campos em 0 = não cacheou.
- Dados: prompts e saídas não são guardados; representações KV e hashes ficam em memória pelo TTL (página de retenção).

## Limites de taxa (D/api/rate-limits)
- Medidos por modelo em RPM, ITPM e OTPM; token bucket (reposição contínua). Haiku 5.5, camada Start: 4.000 RPM, 2.000.000 ITPM,
  400.000 OTPM; Build: 10.000 / 5.000.000 / 1.000.000; Scale: 13.000 / 10.000.000 / 2.000.000.
- ITPM conta `input_tokens` e `cache_creation_input_tokens`; leitura de cache não conta. `max_tokens` não entra no OTPM.
- Limite de rampa (`ramp_limit_exceeded`): salto brusco de uso gera 429 mesmo abaixo do limite; suba no máximo um passo por minuto.
- Cabeçalhos: `retry-after`, `anthropic-ratelimit-requests-*`, `...-input-tokens-*`, `...-output-tokens-*`, `...-tokens-*`
  (`limit`, `remaining`, `reset` em RFC 3339). Nem todo 429 traz `retry-after`.
- Teto mensal por camada: Start US$ 500, Build US$ 1.000, Scale US$ 200.000. Atingido: 429 `rate_limit_error` com
  `details.error_code: "enforced_spend_limit_reached"` e sem `retry-after`, até 00:00 UTC do dia 1. Teto definido por você
  (Console, Spend limits) devolve 400 `invalid_request_error` ("You have reached your specified API usage limits").
- Contagem de tokens tem limite separado do de mensagens.

## Não verificado
- Camada e teto reais da organização do SIL (só no Console).
- Se o SIL passa de 100.000 tokens por prompt (o prompt atual é curto: nome até 500 e descrição até 2000 caracteres).
- Conta do SIL tem desconto negociado ou Priority Tier (Priority não existe no Haiku 5.5).
- Páginas D/build-with-claude/batch-processing e D/about-claude/model-deprecations não lidas.
