# Configuração e validação (docs NestJS v11, @nestjs/config)

Fontes (versão v11 da doc):
- https://docs.nestjs.com/v11/techniques/configuration
- https://docs.nestjs.com/v11/techniques/validation
- https://docs.nestjs.com/v11/migration-guide (item de config)

## ConfigModule.forRoot (v11)
- `isGlobal` evita reimportar; `envFilePath` aceita um caminho ou array; `ignoreEnvFile` lê só o ambiente de runtime.
- Precedência: "the runtime environment variable takes precedence" sobre `.env`; entre vários arquivos, "the first one takes precedence".
- Migração v11: "internal configuration will now always take precedence over environment variables"; `ignoreEnvVars` foi deprecado em favor de `validatePredefined`.
- `load`: array de factories ou namespaces `registerAs`. `cache: true` acelera `get()` de `process.env`. `expandVariables` habilita `${VAR}`.
- `validate`: função síncrona que recebe o env e retorna a config validada; se lançar, o app não sobe.
- `validationSchema`: na doc v11 é um schema Joi; `validationOptions` documenta `allowUnknown` (padrão do pacote true) e `abortEarly` (false); o que não for passado cai nos padrões do Joi.
- `validatePredefined: false` pula a validação de variáveis já presentes no processo. `skipProcessEnv: true` faz `get()` ignorar `process.env`.
- Arquivos de config (factories) "aren't automatically validated"; valide dentro da factory.

## ConfigService
- `get(chave, padrão?)` aceita notação de ponto. Primeiro genérico + `{ infer: true }` infere tipos; segundo genérico `true` remove `undefined`.
- `registerAs('database', fn)` cria namespace (`get('database.host')`) ou injeção por `databaseConfig.KEY` com `ConfigType`.
- `forFeature()`: não leia no construtor (ordem de init indeterminada); leia em `onModuleInit()`.
- Antes de ler `process.env` em factory de módulo dinâmico: `await ConfigModule.envVariablesLoaded`.
- `ConditionalModule.registerWhen(Mod, 'FLAG')`: aborta o start se o hook não resolver em 5 s (timeout é o 3o argumento).

## ValidationPipe (v11)
- DTO precisa ser classe, não interface; não use `import type` em DTO (apagado em runtime).
- Global: `app.useGlobalPipes(new ValidationPipe(...))`; por método: `@UsePipes()`. Injeção em pipe global exige `APP_PIPE` (página pipes).
- `whitelist` remove propriedades sem decorator; `forbidNonWhitelisted` rejeita (exige `whitelist: true`).
- `transform: true` converte o payload em instância do DTO e converte params/query primitivos conforme o tipo; sem ele, use `ParseIntPipe`/`ParseBoolPipe`.
- `disableErrorMessages`, `exceptionFactory`, `errorHttpStatusCode` (padrão `BadRequestException`), `stopAtFirstError`, `forbidUnknownValues`, `errorFormat` (`'list'` padrão ou `'grouped'`).
- Arrays: valide com DTO wrapper ou `ParseArrayPipe({ items: Dto })`; em query, `ParseArrayPipe({ items: Number, separator: ',' })`.
- `PartialType`/`PickType`/`OmitType`/`IntersectionType`: vêm de `@nestjs/mapped-types`, mas com Swagger importe de `@nestjs/swagger` (a doc avisa de "undocumented side-effects").
- Decorator customizado só é validado com `validateCustomDecorators: true` (página custom-decorators).

Não verificado: `getOrThrow()` e `validationSchema` com Zod/Standard Schema (só na doc atual v12; a v11 documenta Joi, e `validate` síncrono); `transformOptions`/`enableImplicitConversion`, `@ValidateNested`/`@Type` e como `@IsOptional` trata `null` (ausentes da página v11); precedência entre factory `load` e `process.env` para a mesma chave; padrão de `transform`.
