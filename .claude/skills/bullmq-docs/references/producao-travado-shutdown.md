# Produção: Redis, jobs travados, shutdown, métricas

Fontes: https://docs.bullmq.io/guide/going-to-production, /guide/workers/stalled-jobs, /guide/workers/graceful-shutdown, /guide/metrics
Versão: links da API em v6; going-to-production e stalled-jobs não citam versão; shutdown cita BullMQ 2.0 (sem QueueScheduler).

## Redis
- Persistência é por sua conta: a doc recomenda AOF (cerca de 1 escrita por segundo costuma bastar).
- `maxmemory-policy` = `noeviction`: "the only setting that guarantees the correct behavior of the queues".
- Dados de job ficam em texto puro: não guarde dado sensível, ou criptografe antes de enfileirar.

## Reconexão
- ioredis: `retryStrategy` padrão tenta para sempre com backoff exponencial entre 1 s e 20 s.
- Worker: `maxRetriesPerRequest: null` (padrão do worker; o BullMQ avisa se você mudar).
- `enableOfflineQueue`: desligar na Queue (falha rápido), manter no Worker (espera reconectar).
- Anexe `error` em worker e queue para a queda de conexão não virar erro não tratado.
- Adicione handlers de `uncaughtException` e `unhandledRejection`; por padrão o Node encerra.
- Teste: Redis fora ao subir, queda de rede durante processamento, shutdown com jobs ativos.

## Jobs travados (stalled)
- O worker precisa renovar o lock do job; se não renova a tempo, o job está stalled, volta para `waiting` e outro worker pega.
- Se atingiu o máximo de stalls, vai para `failed` (a página não nomeia `maxStalledCount` nem dá padrão).
- Causa típica: CPU ocupada que não deixa o event loop renovar o lock. Ceda o event loop com frequência.
- `stalledInterval` define o período de renovação; a página diz que normalmente não precisa mudar.

## Shutdown
- `await worker.close()` espera os jobs ativos terminarem (TS, sem timeout embutido).
- Trate `SIGINT` e `SIGTERM`, chame `worker.close()` e só então `process.exit(0)`.
- Sem fechar, jobs ativos travam e são recuperados por novos workers após cerca de 30 s (padrão, segundo going-to-production).
- A opção `force: true` aparece só para Elixir; não há equivalente documentado em TS.

## Métricas
- `metrics: { maxDataPoints }` no Worker (use a mesma config em todos); `MetricsTime.ONE_WEEK * 2` = 2 semanas por minuto, ~120 KB de RAM por fila.
- Leitura: `queue.getMetrics('completed' | 'failed', start, end)`; retorna `data`, `count`, `meta`.
- Monitore falhas, workers parados e backlog (eventos, Prometheus, OpenTelemetry ou dashboard).

Não verificado: valor padrão de `maxStalledCount` e `stalledInterval`; evento `stalled` (a página não cobre); timeout de `close()` em TS.
