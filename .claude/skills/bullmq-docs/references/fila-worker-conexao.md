# Filas, workers e conexão

Fontes: https://docs.bullmq.io/quick-start, /guide/queues, /guide/workers, /guide/workers/concurrency, /guide/connections
Versão: as páginas linkam a API v6; nenhuma cita 6.7 (patch não verificado).

## Quick start
- `npm install bullmq`. Redis 6.2 ou mais novo (ou Valkey/Dragonfly). Sem opções, conecta em localhost:6379.
- `new Queue('foo')` + `queue.add('myJobName', { foo: 'bar' })`.
- `new Worker('foo', async job => ..., { connection })`. Vários processos worker dividem os jobs em round-robin.
- `QueueEvents` observa todos os workers; os eventos trazem `jobId`, não o `Job` (use `Job.fromId`).

## Queue
- Instanciar `Queue` faz upsert de uma meta-key: fila existente é reaproveitada.
- Desde BullMQ 2.0 não existe mais `QueueScheduler`.
- Subpáginas: auto-removal, bulk, batches, global concurrency, global rate limit, meta, removing jobs.

## Worker
- O processor começa assim que o Worker é criado; `autorun: false` adia até `worker.run()`.
- Retorno do processor vai em `job.returnvalue` e no evento `completed`. Lançar erro move o job para `failed`.
- Eventos do worker: `completed`, `progress` (`job.updateProgress()`), `failed`, `error`.
- Anexe um listener `error` em todo worker; sem ele "your worker may stop processing jobs".
- Terceiro parâmetro do processor: sinal de cancelamento (`AbortSignal`).

## Concorrência
- Padrão 1. `concurrency: N` no Worker, ou vários workers em processos/máquinas (recomendado: soma disponibilidade).
- Só ajuda em trabalho assíncrono (banco, HTTP); para CPU a página recomenda sandboxed processors.
- Dá para mudar o valor com o worker rodando.

## Conexão
- `connection` aceita host/port ou instância ioredis. Worker exige `connection` (pode ser `{}`).
- ioredis em Worker: `maxRetriesPerRequest` deve ser `null`; se você criar o cliente com outro valor, o BullMQ lança erro.
- Queue e Worker podem compartilhar a instância; Worker e QueueEvents ainda abrem uma conexão duplicada (bloqueante), então o cliente precisa ter `duplicate()`.
- Queue usada em endpoint web pode manter o padrão (a página diz 20) ou valor menor para falhar rápido.
- Não use `keyPrefix` do ioredis; use a opção `prefix` do BullMQ.
- Adapters: ioredis (padrão), node-redis (`redis` >= 5), Bun, Valkey GLIDE.

Não verificado: versão exata em que cada comportamento surgiu; mínimo de Redis para outros recursos; `global concurrency` (subpágina não lida).
