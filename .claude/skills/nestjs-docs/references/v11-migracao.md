# Migração para o NestJS 11 (o que quebrou)

Fontes:
- https://docs.nestjs.com/v11/migration-guide (v10 para v11; lida)
- https://docs.nestjs.com/faq/versions (matriz de versões; lida)

Aviso: https://docs.nestjs.com/migration-guide (sem /v11) é a migração v11 para v12, não esta. As páginas sem prefixo /v11 já descrevem recursos da v12.

## Quebras (v10 para v11)
- Node: "NestJS 11 now requires Node.js v20 or higher" (matriz: Nest 11 = Node 20+; RxJS 7.1+).
- Express v5 é o padrão. Curinga precisa de nome: `users/*` vira `users/*splat`; para incluir a raiz, `/users/{*splat}`.
- Middleware global com `forRoutes('*')` vira `forRoutes('{*splat}')`.
- Express v5: `?` opcional vira chaves (`/:file{.:ext}`), regexp não é suportado, e `()[]?+!` precisam de escape com `\`.
- Express v5: query não usa mais `qs` por padrão; `filter[where][name]` quebra, a menos que `app.set('query parser', 'extended')`.
- Fastify: `@nestjs/platform-fastify` v11 suporta Fastify v5; em middleware, `(.*)` deixou de funcionar (use `*splat`).
- Fastify: por padrão só métodos CORS-safelisted; passe PUT/PATCH/DELETE em `methods` ou `enableCors`.
- CacheModule: use o adaptador `Keyv` (`stores` com `KeyvRedis` de `@keyv/redis`) no lugar de `store`; dados em cache passam a ser objeto `{ value, expires }`.
- Hooks de término rodam em ordem inversa à dos de início; módulos globais iniciam primeiro e são destruídos por último.
- `Reflector.getAllAndMerge` retorna objeto (não array de um elemento) quando há uma entrada de metadado do tipo objeto; `getAllAndOverride` agora tipa `T | undefined`.
- Middleware registrado em módulos globais executa primeiro.
- Módulos dinâmicos: "object references are now used to determine if one module is equivalent to another"; para compartilhar, guarde o módulo numa variável e importe a variável. Em testes: ver testes.md.
- Terminus: `HealthIndicatorService` substitui `HealthIndicator` e `HealthCheckError` (legados deprecados).
- @nestjs/config: configuração interna passa a ter precedência sobre variáveis de ambiente; `ignoreEnvVars` deprecado por `validatePredefined`.
- Recomendação da doc: usar npm-check-updates para subir pacotes.

## Já no projeto, o que isso afeta
- Nest 11 + Express 5: revise `forRoutes('*')`, `exclude` com curinga e parsing de query aninhada.
- Shutdown e `onModuleDestroy`: a ordem é inversa à de init.

Não verificado: versões mínimas de cada pacote auxiliar (a página não lista); orientação de Mongoose (página não tem); as mudanças que valem para @nestjs/swagger 11, throttler 6 e bullmq 12 (fora das páginas lidas); o que a v12 muda (só vi o resumo da página /migration-guide, e o projeto está na 11).
