# Jobs: opções, retry, jobId, deduplicação, remoção

Fontes: https://docs.bullmq.io/guide/jobs, /guide/retrying-failing-jobs, /guide/jobs/job-ids, /guide/jobs/deduplication, /guide/queues/auto-removal-of-jobs, /guide/jobs/retrying-job
Versão: links da API em v6; nenhuma página cita 6.7.

## Opções ao adicionar
- `queue.add(nome, dados, opts)`. Opções citadas na página da Queue: `delay`, prioridade, backoff, LIFO, remove-on-complete.
- `defaultJobOptions` da fila define `attempts`/`backoff` para todos; a opção do job sobrescreve.

## Retry e backoff
- `attempts` > 1 liga o retry; sem ele, job falho não é refeito. Sem `backoff`, refaz imediatamente.
- `backoff: { type: 'fixed', delay }` espera constante (ms). `exponential`: `2 ^ (attempts - 1) * delay` ms. `jitter` de 0 a 1 (padrão 0).
- `custom`: função `backoffStrategy` em `settings` do Worker, job com `backoff: { type: 'custom' }`. Retorno 0 = volta ao fim da espera; -1 = vai para `failed`.
- Job falha quando o processor lança erro ou quando trava além do máximo de stalls. Lance objetos `Error`.
- Job reenfileirado mantém a prioridade.
- `job.retry()` só funciona em `completed` ou `failed` (padrão `failed`); `job.retry('completed')`.

## jobId
- Padrão: contador crescente por fila. `jobId` custom é único por fila.
- ID já existente: o novo job é ignorado. Job removido (manual ou por removeOnComplete/Fail) não conta; o ID pode ser reusado.
- Proibido `:` (use `-` ou `_`). Só dígitos é rejeitado: `Error: Custom Id cannot be integers`; use prefixo, ex. `job-123`.

## Deduplicação (`deduplication: { id, ... }`)
- Simples: ignora IDs iguais enquanto o job não terminou (nem completed nem failed).
- Throttle: `ttl` em ms desde a criação; iguais dentro da janela são ignorados.
- Debounce: `delay` + `ttl` + `extend: true` + `replace: true`; fica só o mais recente.
- Evento `deduplicated` (QueueEvents) com `jobId`, `deduplicationId`, `deduplicatedJobId`.
- Remover chave: `queue.removeDeduplicationKey(id)` ou `job.removeDeduplicationKey()` (só se esse job causou a deduplicação).

## Limpeza (removeOnComplete / removeOnFail)
- Padrão: completed e failed ficam para sempre. `true` remove tudo ao terminar (qualquer nome).
- Número = quantos manter (ex. 1000 / 5000). Objeto `{ age (segundos), count }`.
- A remoção é preguiçosa: só ocorre quando outro job completa/falha.

Não verificado: `UnrecoverableError` (a página de retry não menciona); versão em que a deduplicação surgiu; `clean()` (não citado); opções `lifo`/`priority` em detalhe.
