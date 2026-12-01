# Injeção, módulos, escopos e lifecycle (docs NestJS v11)

Fontes (versão v11 da doc):
- https://docs.nestjs.com/v11/modules
- https://docs.nestjs.com/v11/providers
- https://docs.nestjs.com/v11/fundamentals/custom-providers
- https://docs.nestjs.com/v11/fundamentals/injection-scopes
- https://docs.nestjs.com/v11/fundamentals/circular-dependency
- https://docs.nestjs.com/v11/fundamentals/dynamic-modules
- https://docs.nestjs.com/v11/fundamentals/lifecycle-events

## Módulos
- `@Module()`: `providers`, `controllers`, `imports`, `exports` (exports = subconjunto de providers visível a quem importa).
- "The module encapsulates providers by default": só injeta o que é do módulo ou exportado por módulo importado.
- Módulos são singletons; todo módulo é compartilhável. Um módulo pode re-exportar módulos que importa.
- "module classes themselves cannot be injected as providers" (dependência circular).
- `@Global()`: registrar uma vez, na raiz ou core; "not recommended as a design practice".

## Providers e custom providers
- Provider entra no array `providers` do módulo; `@Optional()` no construtor torna a dependência opcional.
- Prefira injeção por construtor; por propriedade só se a classe estende outra.
- `useValue` (constante/mock), `useClass` (classe escolhida em runtime), `useFactory` (`inject` na mesma ordem; item pode ser `optional`), `useExisting` (alias).
- Token não-classe (string, symbol, enum) exige `@Inject(token)`.
- Interface não existe em runtime: use token string/`Symbol` ou classe abstrata (serve de contrato e de token).
- Provider custom é do módulo que o declara; para compartilhar, exporte o token ou o objeto do provider.

## Escopos (injection-scopes)
- `DEFAULT` (singleton), `REQUEST` (um por requisição), `TRANSIENT` (um por consumidor).
- Escopo REQUEST sobe a cadeia: controller que depende de provider REQUEST também vira REQUEST. Transient não propaga.
- `REQUEST` (de `@nestjs/core`) é sempre request-scoped; declarar escopo nele é ignorado. GraphQL usa `CONTEXT`.
- `INQUIRER` entrega a classe que construiu o provider.
- Durable providers: registrar `ContextIdStrategy` antes das requisições; útil para multi-tenant.
- Doc recomenda singleton, salvo necessidade; gateways WebSocket, estratégias Passport e controllers Cron devem ser singletons.

## Dependência circular
- `forwardRef(() => X)` com `@Inject()` nos dois lados (providers) e nos dois `imports` (módulos).
- Alternativa: refatorar e usar `ModuleRef` para buscar o provider de um dos lados.
- "Barrel files should be omitted" para classes de módulo/provider. Ordem de instanciação é indeterminada.
- Ciclo com `Scope.REQUEST` pode gerar dependências `undefined`.

## Módulos dinâmicos
- Convenção (não imposta): `register` (por chamador), `forRoot` (uma vez, reaproveitado), `forFeature` (ajusta o `forRoot`); cada um com versão `*Async`.
- `ConfigurableModuleBuilder`: gera `ConfigurableModuleClass` e `MODULE_OPTIONS_TOKEN`; `setClassMethodName('forRoot')` renomeia.
- `setExtras` (ex.: `isGlobal`): extras não chegam ao `MODULE_OPTIONS_TOKEN`.
- Opções async: `useFactory`, `useClass`, `useExisting` são mutuamente exclusivas.
- v11: módulo dinâmico é comparado por referência de objeto (ver v11-migracao.md).

## Lifecycle hooks
- Início: `onModuleInit`, depois `onApplicationBootstrap` (disparam em `app.init()`/`app.listen()`).
- Fim: `onModuleDestroy`, `beforeApplicationShutdown`, `onApplicationShutdown`; só em `app.close()` ou sinal, e sinal exige `app.enableShutdownHooks()`.
- `app.close()` não termina o processo Node. Hooks async são aguardados.
- "not triggered for request-scoped classes".
- Windows: `SIGTERM` nunca funciona. Vários apps no mesmo processo (testes em paralelo) geram aviso de listeners.
- Ordem de init depende da ordem dos imports de módulos (v11); término em ordem inversa desde v11 (ver v11-migracao.md).

Não verificado: `APP_GUARD` não ser recuperável por `app.get()` e herança de `@Optional()` em subclasses (só vi na doc atual v12); async providers (`useFactory` async) não foram lidos, pois a página custom-providers remete a outro capítulo; `provideInjectionTokensFrom` não aparece na doc v11.
