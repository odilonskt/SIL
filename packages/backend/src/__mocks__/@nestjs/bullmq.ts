// Mock manual só pro ambiente de teste — @nestjs/bullmq (e @nestjs/bull-shared,
// que ele reexporta) são publicados como ESM puro, que o Jest não consegue
// transformar pra CommonJS (mesmo motivo do mock de @nestjs/mapped-types
// nesta mesma pasta). Nunca é usado em runtime real: só evita que o parser
// quebre ao carregar um provider (ex.: CampaignQueueService,
// CampaignRunProcessor) como token de DI num teste unitário que mocka a
// implementação real desses providers.
export function InjectQueue(_name: string): ParameterDecorator {
  return () => {};
}

export function Processor(_name: string): ClassDecorator {
  return () => {};
}

export class WorkerHost {}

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
  static registerQueue(): DynamicModuleLike {
    return { module: BullModule };
  }
}
