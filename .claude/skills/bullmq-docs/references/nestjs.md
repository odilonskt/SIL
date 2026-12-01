# NestJS: @nestjs/bullmq

Fonte: https://docs.nestjs.com/v11/techniques/queues
Versão: página dos docs do NestJS v11. Não cita versão de `@nestjs/bullmq` nem de `bullmq`, e linka a API do BullMQ v4. Que valha para `@nestjs/bullmq` ^12 / `bullmq` ^6.7 não foi confirmado.

## Instalação e módulo
- `npm install --save @nestjs/bullmq bullmq` (o pacote `@nestjs/bull`/`bull` é o legado, em modo de manutenção).
- `BullModule.forRoot({ connection: { host, port } })` na raiz. Opções: `connection`, `prefix`, `defaultJobOptions`, `settings`, `extraOptions`.
- `BullModule.registerQueue({ name: 'audio' })`; várias configs registram várias filas. Opções por fila (ex. `connection`) sobrescrevem as compartilhadas.
- Config nomeada: `forRoot('key', {...})` + `configKey` em `registerQueue()`.
- Assíncrono: `forRootAsync` com `useFactory` + `inject`, `useClass` (`SharedBullConfigurationFactory`) ou `useExisting`; `registerQueueAsync` recebe `name` fora da factory.
- Fluxos pai-filho: `BullModule.registerFlowProducer({ name })`.

## Produtor
- `@InjectQueue('audio') private queue: Queue`; `queue.add(nome, dados, opts)`.
- Opções listadas: `priority`, `delay`, `attempts`, `repeat`, `backoff`, `lifo`, `jobId`, `removeOnComplete`, `removeOnFail`, `stackTraceLimit`.
- Atenção: `repeat` aparece na lista do Nest, mas a doc do BullMQ diz que foi removido no v6 (veja agendamento-rate-limit.md). Divergência de docs não resolvida.

## Consumidor
- `@Processor('audio')` em classe que estende `WorkerHost` e implementa `process(job)`; o retorno fica no job. Registre a classe como provider.
- BullMQ não tem `@Process('nome')`: faça `switch (job.name)` dentro de `process`.
- `@Processor({ name, scope: Scope.REQUEST })` cria uma instância por job; injete `JOB_REF` de `@nestjs/bullmq`.
- Opções de worker no decorator: a página só mostra `name` e `scope`.

## Eventos
- Do worker: `@OnWorkerEvent('active')` dentro da classe `@Processor`.
- Da fila: classe `@QueueEventsListener('audio')` que estende `QueueEventsHost`, com `@OnQueueEvent('active')`.

## Gestão
- `pause()` impede novos jobs (ativos terminam); `resume()` retoma.
- Processo separado: `processors: [join(__dirname, 'processor.js')]` em `registerQueue()`; sem injeção de dependência.
- `extraOptions: { manualRegistration: true }` + `BullRegistrar.register()`: nada processa até chamar.

Não verificado: versão do pacote; como passar `concurrency`/`limiter` ao worker via decorator (a página não mostra); shutdown pelo módulo Nest.
