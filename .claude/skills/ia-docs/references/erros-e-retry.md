# Erros, retry e timeout (lido em 2026-12-04)

`A` = https://aistudio.google.com . Fontes: `A/docs/api-errors.md?generate-content=true`, `A/docs/troubleshooting`.

## Corpo de erro
JSON com `error`: `code` (HTTP numérico), `status` (texto gRPC em maiúsculas), `message` e `details` opcional. Leia `error.status`, não só o HTTP.

## Códigos
| HTTP | `error.status` | Causa e ação |
|---|---|---|
| 400 | INVALID_ARGUMENT | corpo malformado, campo ausente, recurso de versão nova em endpoint antigo; corrija, não retente |
| 400 | FAILED_PRECONDITION | nível gratuito indisponível no país e sem faturamento |
| 402 | RESOURCE_EXHAUSTED | créditos pré-pagos zerados (barra todas as chaves); não retente até repor |
| 403 | PERMISSION_DENIED | chave errada, bloqueada ou vazada; projeto sem verificação, restrito ou com cobrança pendente |
| 404 | NOT_FOUND | arquivo referenciado ou parâmetro incompatível com a versão da API; confira também modelo e `/v1` x `/v1beta` |
| 429 | RESOURCE_EXHAUSTED | RPM, TPM, RPD ou gasto por 10 min; espere e retente, reduza taxa ou tamanho |
| 499 | CANCELLED | conexão fechada antes do fim (timeout do cliente) |
| 500 | INTERNAL | erro do servidor, por exemplo entrada longa demais; reduza, troque de modelo ou retente |
| 503 | UNAVAILABLE | sobrecarga temporária; retente ou troque de modelo |
| 504 | DEADLINE_EXCEEDED | não terminou a tempo (prompt grande); aumente o timeout do cliente |

O 404 de modelo descontinuado não está descrito nessas páginas; a de modelos diz que a API roteia `gemini-2.5-flash` para `gemini-3.5-flash-lite` (A/docs/deprecations).

## Retry (A/docs/troubleshooting)
- Retentar só transitórios: 429, 408, 5xx. Não retentar 400, 402, 403.
- Backoff exponencial (1, 2, 4, 8 s), com jitter aleatório e limite de tentativas.
- O SDK Python retenta até 4 vezes, a partir de ~1 s, máximo de 60 s, em timeout, rede, 429 e 5xx. Sem SDK, o código faz tudo isso.
- A doc não dá `retry-after` nem tempo de espera para 429.

## Timeout
A doc não fixa valor: trata timeout como transitório e manda aumentar o do cliente no 504. Os 20 s do SIL são escolha do projeto.

## Bloqueio de segurança
Em generateContent o bloqueio vem como `promptFeedback.blockReason` ou `finishReason` (ver seguranca-privacidade.md). O erro HTTP 400 com código `safety`/`prohibited_content` é descrito para a Interactions API (`A/docs/safety-settings`). Mude a entrada, não repita igual.

## Não verificado
- `Retry-After` no 429; limite de `maxOutputTokens` x 504.
- Se 429 por RPM e por cota diária têm `error.details` distintos em generateContent (a página da Interactions API separa `rate_limit_exceeded` de `quota_exceeded`).
