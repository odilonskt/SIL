# Ciclo de requisição, enhancers e decorators (docs NestJS v11)

Fontes (todas lidas na versão v11 da doc):
- https://docs.nestjs.com/v11/faq/request-lifecycle
- https://docs.nestjs.com/v11/middleware
- https://docs.nestjs.com/v11/guards
- https://docs.nestjs.com/v11/interceptors
- https://docs.nestjs.com/v11/pipes
- https://docs.nestjs.com/v11/exception-filters
- https://docs.nestjs.com/v11/fundamentals/execution-context
- https://docs.nestjs.com/v11/custom-decorators
- https://docs.nestjs.com/v11/techniques/versioning

## Ordem (request-lifecycle)
1. Middleware: global primeiro, depois os de módulo.
2. Guards: global, controller, rota. Rodam "after all middleware, but before any interceptor or pipe".
3. Interceptors (antes): global, controller, rota.
4. Pipes: global, controller, rota, depois parâmetro da rota.
5. Controller, depois service.
6. Interceptors (depois): rota, controller, global (ordem inversa).
7. Exception filters: rota, controller, global. "the only component that do not resolve global first".
- Pipes de vários parâmetros: do último parâmetro com pipe até o primeiro. `@UsePipes()`: FIFO.
- "exceptions cannot be passed from filter to filter". Use herança entre filtros.
- Filtros só rodam em exceção não capturada; try/catch próprio não aciona filtro.
- Ordem de middleware entre módulos: raiz primeiro, depois conforme o array `imports`.

## Middleware
- Registro em `configure()` de um módulo que implementa `NestModule`; "no place for middleware in the @Module() decorator".
- `forRoutes()` aceita string, `{ path, method }` (RequestMethod) ou classe de controller; `apply(a, b)` roda em sequência.
- Só classe (`@Injectable`) injeta dependências. `app.use()` global não acessa o container de DI.
- O Nest registra `json` e `urlencoded` do body-parser por padrão; para customizar, `bodyParser: false`.
- Strings de caminho: hífen e ponto são literais; `abcd/` sem caracteres extras não casa com a rota.

## Guards
- `CanActivate.canActivate()` retorna boolean, Promise ou Observable. `false` vira `ForbiddenException`; para outro erro, lance a exceção.
- Exceção de guard vai para a camada de exceções (filtros globais e do contexto).
- `app.useGlobalGuards()` não injeta dependências; use `{ provide: APP_GUARD, useClass }` em um módulo.
- Metadados: `Reflector.createDecorator<T>()` e `reflector.get(Decorator, context.getHandler())`.

## Interceptors
- `intercept(context, next)`: `next.handle()` devolve Observable; sem chamar `handle()` o handler "won't be executed at all".
- Mapeamento de resposta com `map()` não funciona com `@Res()` (estratégia específica da biblioteca).
- `catchError` troca exceções; `timeout(5000)` com `TimeoutError` mapeado para `RequestTimeoutException`.
- Global: `useGlobalInterceptors()` sem DI; `APP_INTERCEPTOR` com DI.

## Pipes
- Passe a classe (DI) ou a instância (opções). Pipe que lança impede a execução do controller.
- `Parse*` lançam em null/undefined; ponha `DefaultValuePipe` antes: `@Query('page', new DefaultValuePipe(0), ParseIntPipe)`.
- ParseUUIDPipe (v11 doc): aceita versões 3, 4 e 5 por padrão.
- `metatype` é `Object` se o parâmetro for interface e `undefined` sem tipo.
- `useGlobalPipes()` sem DI; `APP_PIPE` com DI. Em app híbrido, `useGlobalPipes()` não cobre microsserviços.

## Exception filters
- `@Catch(Tipo)`; `@Catch()` pega tudo. Catch-all deve ser declarado primeiro quando combinado com filtro específico.
- `useGlobalFilters()` sem DI e não cobre gateways nem apps híbridos; `APP_FILTER` injeta.
- Exceções built-in (`IntrinsicException`) não são logadas pelo filtro padrão; use filtro próprio.
- `HttpException`: `response` string troca só a `message`; objeto troca o corpo; `cause` não é serializada.
- Filtro que estende `BaseExceptionFilter`, escopo método/controller: não instanciar com `new`.

## Execution context e decorators
- `ExecutionContext` estende `ArgumentsHost`; `getHandler()` e `getClass()` devolvem referências, não instâncias.
- `getAllAndOverride([handler, class])`: o do método vence (`['admin']`). `getAllAndMerge`: junta (`['user','admin']`).
- `@SetMetadata` direto na rota "not good practice"; embrulhe em decorator.
- `createParamDecorator((data, ctx) => ...)`; `ValidationPipe` não valida decorator customizado sem `validateCustomDecorators: true`.
- `@ApiHideProperty()` do swagger não funciona dentro de `applyDecorators`.

## Versionamento
- Tipos: URI (padrão, prefixo `v`), Header, Media Type, Custom (`extractor`). `@Version` na rota sobrepõe a do controller.
- `VERSION_NEUTRAL` casa qualquer versão; com versionamento ligado e rota sem versão (sem `defaultVersion`): 404.
- `extractor` com string/array vazia: 404. Seleção da maior versão em array não é confiável no Express.

Não verificado: precedência entre vários `APP_GUARD` e restrição de exceção de middleware só a filtros globais (a doc atual v12 diz; as páginas v11 não); semântica de `tap()` em erro (v11 diz que roda em término "exceptional"; v12 diz o contrário).
