# Testes com @nestjs/testing (docs NestJS v11)

Fonte (versão v11 da doc): https://docs.nestjs.com/v11/fundamentals/testing

## Montagem
- `Test.createTestingModule({...})` recebe os mesmos metadados de `@Module()`; termine com `compile()`.
- "The `compile()` method is **asynchronous** and therefore has to be awaited."
- `moduleRef.get(Classe)` pega instâncias estáticas (controllers e providers singleton).
- Jest é o runner padrão na doc v11; a doc diz que o Nest não prende você a uma ferramenta.

## Escopo REQUEST e TRANSIENT
- `get()` não serve para provider com escopo; use `await moduleRef.resolve(Classe)`.
- "The `resolve()` method returns a unique instance of the provider, from its own DI container sub-tree": duas chamadas devolvem referências diferentes.
- Para compartilhar o mesmo sub-tree: `ContextIdFactory.create()` e fazer `ContextIdFactory.getByRequest` (spy) devolver esse contextId; depois `moduleRef.resolve(Classe, contextId)`.

## Overrides
- `overrideProvider(Token)`, `overrideGuard`, `overrideInterceptor`, `overrideFilter`, `overridePipe`: cada um aceita `useClass`, `useValue` ou `useFactory`.
- `overrideModule(M).useModule(Outro)` troca um módulo inteiro.
- Guard global registrado com `APP_GUARD`: para poder trocá-lo, registre com `useExisting` apontando para a classe, e liste a classe também como provider (a doc mostra a troca de `useClass` para `useExisting`).
- `setLogger()` define o logger dos testes; por padrão só logs de nível "error" saem no console.

## Auto-mock
- `useMocker(token => ...)` cria mock para dependências ausentes.
- `REQUEST` e `INQUIRER` não são auto-mockados ("already pre-defined in the context"); sobrescreva à mão.

## E2E
- `moduleRef.createNestApplication()`, depois `await app.init()`; `request(app.getHttpServer())` com Supertest; `app.close()` no `afterAll`.
- Fastify: `await app.init()` e `await app.getHttpAdapter().getInstance().ready()`; requisições com `app.inject()`.
- `compile()` não cria adaptador HTTP: `HttpAdapterHost#httpAdapter` fica `undefined` até `createNestApplication()`.
- Arquivos: unit `.spec.ts` ao lado da classe; e2e na pasta `test` com sufixo `.e2e-spec.ts`.
- Vários apps Nest no mesmo processo (Jest em paralelo) com `enableShutdownHooks()` geram aviso de excesso de listeners (página lifecycle-events v11).

## Módulos dinâmicos nos testes (migração v10 para v11)
- v11 compara módulos dinâmicos por referência; para achar uma instância específica a doc de migração lista: deduplicar o módulo, `module.select(ParentModule).get(Target)`, `module.get(Target, { each: true })` ou `moduleIdGeneratorAlgorithm: 'deep-hash'` em `Test.createTestingModule`.
- Fonte dessa seção: https://docs.nestjs.com/v11/migration-guide

Não verificado: `registerRequestByContextId` (não aparece na página v11); `CapturingLogger`, `NodeAdapter` e Vitest como padrão aparecem só na doc atual (v12), não na v11; configuração do Jest e `module.close()` não estão na página; se `overrideModule` casa módulos dinâmicos por referência na v11 (a v12 diz que sim, a v11 só mostra `useModule`).
