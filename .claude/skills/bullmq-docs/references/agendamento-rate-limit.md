# Agendamento (delay, job schedulers) e rate limit

Fontes: https://docs.bullmq.io/guide/jobs/delayed, /guide/job-schedulers, /guide/jobs/repeatable, /guide/job-schedulers/manage-job-schedulers, /guide/rate-limiting
Versão: Job Schedulers é a API do v6; links da API em v6; nenhuma página cita 6.7.

## Delay
- `{ delay: ms }` põe o job no conjunto "delayed"; depois roda como job normal.
- Não há garantia de horário exato; depende de carga dos workers e de outros delayed no mesmo instante.
- Para data/hora específica: calcule os ms até o alvo e passe como `delay`.
- `job.changeDelay(ms)` reagenda a partir de agora; só em job `delayed`.

## Job Schedulers (substitui repeatable jobs)
- Repeatable foi deprecado desde 5.16.0 e removido no v6. Removidos: opção `repeat` em `add`/`addBulk`, classe `Repeat`, `getRepeatableJobs`, `removeRepeatable`, `removeRepeatableByKey`.
- Use `queue.upsertJobScheduler(id, repeat, template)`: chamar de novo com o mesmo id atualiza (não duplica).
- `every: ms` ou `pattern` (cron). Exemplo da doc em TS: 6 campos (`"0 15 3 * * *"`).
- Fuso: `tz: 'UTC'`; a opção antiga `utc` foi removida.
- Template: `name`, `data`, `opts` (backoff, attempts, removeOnFail...) herdados por cada job gerado.
- O primeiro job é criado sem delay. O próximo só é gerado quando o anterior começa a processar; fila ocupada reduz a frequência.
- Sempre há um job em "Delayed" enquanto o scheduler está ativo.
- Não dá para escolher `jobId` de job agendado; diferencie pelo nome.
- Gerenciar: `getJobSchedulers`, `getJobScheduler(id)`, `removeJobScheduler(id)` (true se existia, false se não).
- Antes de subir o v6, seguir o guia "Migrate from v5 to v6".

## Rate limit
- `limiter: { max, duration }` no Worker (ex. 10 por 1000 ms). É global na fila, somando todos os workers.
- Jobs limitados ficam em `waiting`. Passe `limiter` ao worker, pois `limiter.max` decide se a checagem roda.
- Limite externo (ex. HTTP 429): `worker.rateLimit(ms)` e depois lance `Worker.RateLimitError()`; o job volta à espera sem falhar.
- `queue.getRateLimitTtl()` > 0 = fila limitada; `queue.removeRateLimitKey()` zera.
- Limite por grupo (group key) foi removido no BullMQ 3.0.

Não verificado: `startDate`/`endDate`/`limit`/`immediately` de schedulers (a página não cobre); assinatura completa de `upsertJobScheduler`; subpágina Global Rate Limit.
