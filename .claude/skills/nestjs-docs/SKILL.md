---
name: nestjs-docs
description: Consulta a mecânica do NestJS 11 conforme a documentação oficial (docs.nestjs.com/v11) e aponta a referência certa. Use ao mexer em módulo, provider, escopo de injeção, dependência circular, ordem de guard/pipe/interceptor/filter/middleware, lifecycle hook, teste com Test.createTestingModule, ConfigModule, ValidationPipe, versionamento de rota ou ao subir/descer versão do Nest. Não cobre segurança nem DDD (ver nestjs-seguranca-solid).
---

# nestjs-docs

Resumo da doc oficial, versão v11. Abra só a referência da tarefa.
Páginas sem `/v11/` na URL já descrevem a v12; confira sempre o prefixo.

## Tarefa -> referência

| Tarefa | Arquivo |
|---|---|
| Ordem de middleware, guard, interceptor, pipe, filter | references/ciclo-de-requisicao.md |
| Escrever guard, interceptor, pipe, filter, decorator | references/ciclo-de-requisicao.md |
| Versionar rotas (URI, header, media type) | references/ciclo-de-requisicao.md |
| Exportar provider, módulo global, módulo dinâmico | references/injecao-e-modulos.md |
| Escopo REQUEST/TRANSIENT, token custom, `@Optional` | references/injecao-e-modulos.md |
| Dependência circular (`forwardRef`, `ModuleRef`) | references/injecao-e-modulos.md |
| `onModuleInit`, shutdown hooks, `app.close()` | references/injecao-e-modulos.md |
| `Test.createTestingModule`, overrides, e2e | references/testes.md |
| `ConfigModule`, `ConfigService`, `registerAs` | references/config-validacao.md |
| `ValidationPipe`, DTO, mapped types | references/config-validacao.md |
| O que quebrou do Nest 10 para o 11 | references/v11-migracao.md |

## Armadilhas (fato da doc e página)

1. Provider é privado ao módulo; só vale o que está em `exports` de módulo importado.
   https://docs.nestjs.com/v11/modules
2. Interface não existe em runtime: use token string/`Symbol` ou classe abstrata com `@Inject`.
   https://docs.nestjs.com/v11/fundamentals/custom-providers
3. Escopo REQUEST sobe a cadeia (controller dependente vira REQUEST); TRANSIENT não propaga.
   https://docs.nestjs.com/v11/fundamentals/injection-scopes
4. Hooks de lifecycle não disparam em classe request-scoped; shutdown hooks exigem `enableShutdownHooks()`.
   https://docs.nestjs.com/v11/fundamentals/lifecycle-events
5. `useGlobalGuards/Pipes/Filters/Interceptors` não injetam dependências; use `APP_GUARD`, `APP_PIPE`, `APP_FILTER`, `APP_INTERCEPTOR`.
   https://docs.nestjs.com/v11/guards
6. Filtros resolvem de baixo para cima (rota, controller, global); exceção não passa de filtro para filtro.
   https://docs.nestjs.com/v11/faq/request-lifecycle
7. `Parse*Pipe` lançam em null/undefined: `DefaultValuePipe` vem antes; pipes de vários parâmetros rodam do último ao primeiro.
   https://docs.nestjs.com/v11/pipes
8. `ValidationPipe` não valida decorator customizado sem `validateCustomDecorators: true`, e não valida elementos de array sem `ParseArrayPipe`/DTO wrapper.
   https://docs.nestjs.com/v11/custom-decorators
9. Nest 11 (Express 5): curinga precisa de nome (`forRoutes('{*splat}')`) e a query não usa mais `qs` por padrão.
   https://docs.nestjs.com/v11/migration-guide
10. Nest 11: módulo dinâmico é igualado por referência de objeto; em teste, `moduleIdGeneratorAlgorithm: 'deep-hash'` ou `get(X, { each: true })`.
    https://docs.nestjs.com/v11/migration-guide

Cada referência termina com uma linha "Não verificado": o que não consta na página não vale como fato.
