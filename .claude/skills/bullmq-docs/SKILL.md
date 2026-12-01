---
name: bullmq-docs
description: Consulta fatos da documentação oficial do BullMQ (v6) e do @nestjs/bullmq (NestJS 11) sobre filas, workers, jobs, retry/backoff, delay, job schedulers, deduplicação por jobId, rate limit, jobs travados, shutdown e Redis em produção. Use ao criar fila, worker ou @Processor, agendar job repetível, configurar retry, deduplicar, investigar job travado, fechar worker ou ajustar o Redis.
---

# BullMQ: índice da documentação

Só mecânica de filas. Segurança e revalidação de permissão em job: `.claude/skills/nestjs-seguranca-solid/references/filas-jobs.md`.
As páginas linkam a API v6; nenhuma cita o patch 6.7. Leia só a referência da tarefa.

## Tarefa -> referência

| Tarefa | Arquivo |
|---|---|
| Criar Queue/Worker, concorrência, eventos, conexão ioredis | references/fila-worker-conexao.md |
| attempts, backoff, jobId, deduplicação, removeOnComplete/Fail, job.retry | references/jobs-retry-dedup.md |
| delay, job agendado/repetível (Job Schedulers), rate limit | references/agendamento-rate-limit.md |
| Redis em produção, reconexão, job travado, shutdown, métricas | references/producao-travado-shutdown.md |
| @Processor, WorkerHost, @InjectQueue, registerQueue, eventos no Nest | references/nestjs.md |

## 10 armadilhas

1. Redis precisa de `maxmemory-policy noeviction`; é "the only setting that guarantees the correct behavior of the queues". https://docs.bullmq.io/guide/going-to-production
2. Em Worker com ioredis, `maxRetriesPerRequest` deve ser `null`; senão o BullMQ lança erro. https://docs.bullmq.io/guide/connections
3. Todo worker precisa de listener `error`; sem ele o worker pode parar de processar. https://docs.bullmq.io/guide/workers
4. `jobId` repetido é ignorado em silêncio; não use `:` nem só dígitos; job removido libera o ID. https://docs.bullmq.io/guide/jobs/job-ids
5. Sem `attempts` > 1 não há retry; sem `backoff` o retry é imediato. https://docs.bullmq.io/guide/retrying-failing-jobs
6. Repeatable jobs (`repeat` no `add`) foram removidos no v6: use `upsertJobScheduler`, que não aceita `jobId` custom. https://docs.bullmq.io/guide/jobs/repeatable
7. `delay` não é exato: "not guaranteed that the job will be processed at the exact delayed time". https://docs.bullmq.io/guide/jobs/delayed
8. Completed e failed ficam para sempre; defina `removeOnComplete`/`removeOnFail` (remoção preguiçosa). https://docs.bullmq.io/guide/queues/auto-removal-of-jobs
9. Trate SIGINT/SIGTERM com `await worker.close()`; senão jobs ativos travam e voltam só após ~30 s. https://docs.bullmq.io/guide/going-to-production
10. No Nest o BullMQ não tem `@Process('nome')`: use `switch (job.name)` no `process`. https://docs.nestjs.com/v11/techniques/queues

## No SIL (conferido no código, 2026-11-30)
- Agendamentos já usam `upsertJobScheduler` / `removeJobScheduler` (analytics, `sales-post-sweep`, `campaign-queue.service.ts`); não use `repeat` no `add`.
- Redis com `--maxmemory-policy noeviction` nos três compose; `maxRetriesPerRequest: null` em `shared/queue/queue.module.ts`.

Divergência aberta: a lista de opções do Nest ainda cita `repeat`, removido no v6 pela doc do BullMQ.
