// Mock manual só pro ambiente de teste — @nestjs/bullmq (e @nestjs/bull-shared,
// que ele reexporta) são publicados como ESM puro, que o Jest não consegue
// transformar pra CommonJS (mesmo motivo do mock de @nestjs/mapped-types
// nesta mesma pasta). Nunca é usado em runtime real: só evita que o parser
// quebre ao carregar um provider (ex.: CampaignQueueService,
// CampaignRunProcessor) como token de DI.
//
// Reproduz o suficiente do comportamento real (não só decorators no-op) pra
// que o AppModule inteiro consiga bootstrapar num teste e2e sem Redis:
// InjectQueue/getQueueToken usam o mesmo formato de token ("BullQueue_<nome>",
// conferido direto no código-fonte de @nestjs/bull-shared) e registerQueue
// registra um provider de verdade sob esse token — uma Queue falsa com
// métodos no-op, não uma conexão real com Redis.
import { Inject } from '@nestjs/common';

export function getQueueToken(name?: string): string {
  return name ? `BullQueue_${name}` : 'BullQueue_default';
}

export function InjectQueue(name?: string): ParameterDecorator {
  return Inject(getQueueToken(name));
}

export function Processor(_name: string): ClassDecorator {
  return () => {};
}

// Decorator de método no-op (#74, @OnWorkerEvent('failed')): nos testes de
// unidade/e2e o handler é chamado diretamente (nunca via emissão real de
// evento do BullMQ), então só precisa existir e não lançar ao decorar.
export function OnWorkerEvent(_eventName: string): MethodDecorator {
  return () => {};
}

export class WorkerHost {}

function createFakeQueue() {
  return {
    upsertJobScheduler: async () => undefined,
    removeJobScheduler: async () => undefined,
    add: async () => undefined,
    close: async () => undefined,
  };
}

interface RegisterQueueOptions {
  name?: string;
}

interface DynamicModuleLike {
  module: unknown;
  providers?: unknown[];
  exports?: unknown[];
}

export class BullModule {
  static forRoot(): DynamicModuleLike {
    return { module: BullModule };
  }

  static forRootAsync(): DynamicModuleLike {
    return { module: BullModule };
  }

  static registerQueue(...options: RegisterQueueOptions[]): DynamicModuleLike {
    const providers = options.map((opt) => ({
      provide: getQueueToken(opt.name),
      useValue: createFakeQueue(),
    }));
    return { module: BullModule, providers, exports: providers.map((p) => p.provide) };
  }
}
