# v7: upgrade, prisma.config.ts, generator, driver adapter

Fontes (todas descrevem Prisma ORM v7):
- https://www.prisma.io/docs/orm/more/upgrade-guides/upgrading-versions/upgrading-to-prisma-7
- https://www.prisma.io/docs/orm/reference/prisma-config-reference
- https://www.prisma.io/docs/orm/v7/prisma-schema/overview/generators
- https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/database-drivers
- https://www.prisma.io/docs/orm/v7/core-concepts/supported-databases/postgresql

## Upgrade para a v7 (página de upgrade)
- Pré-requisitos: Node mínimo 20.19.0 (recomendado 22.x); TypeScript mínimo 5.4.0 (recomendado 5.9.x).
- A v7 é distribuída como ES module: a página manda pôr `"type": "module"` no package.json e ajustar o tsconfig (`module: ESNext`, `moduleResolution: bundler`, `target: ES2023`).
- `prisma-client-js` está sendo removido; use o provider `prisma-client` (sem Rust). `output` é obrigatório; o client não vai mais para `node_modules`.
- `url`, `directUrl` e `shadowDatabaseUrl` do bloco `datasource` estão deprecated: mova para `prisma.config.ts`. Se usava `directUrl` nas migrations, passe esse valor como `url` no config.
- A v7 não carrega variáveis de ambiente sozinha: use `dotenv` com a CLI.
- `migrate dev` e `migrate reset` não rodam mais o seed; use `npx prisma db seed`.
- `--skip-generate` saiu de `migrate dev` e `db push`; esses comandos não rodam `prisma generate`: rode você.
- `prisma db execute` não aceita mais `--schema` nem `--url`; `migrate diff` usa `--from-config-datasource` e `--to-config-datasource`.
- `prisma.$use(...)` (middleware) foi removido; use Client Extensions (`$extends`, hooks `query`).
- Metrics (preview) removido. MongoDB: a página diz para não subir para a v7 (sem suporte).
- SSL: a v7 usa `node-pg`; pode aparecer `P1010`. A página oferece `ssl: { rejectUnauthorized: false }` no adapter ou configurar os certificados (`NODE_EXTRA_CA_CERTS`).
- `--url` em `db push`/`migrate dev` exige Prisma 7.2.0 ou superior.

## prisma.config.ts (referência do config, v7)
- Nomes aceitos: `prisma.config.*` ou `.config/prisma.*` (js, ts, mjs, cjs, mts, cts). Raiz do projeto, ao lado do package.json.
- Campos: `schema` (arquivo ou pasta; padrão `./prisma/schema.prisma` ou `./schema.prisma`), `migrations.path`, `migrations.seed`, `migrations.initShadowDb`, `datasource.url` (obrigatório), `datasource.shadowDatabaseUrl`, `tables.external`/`enums.external` (exigem `experimental.externalTables: true`), `views.path`, `typedSql.path`.
- Removidos na v7: `datasource.directUrl`, `adapter`, `engine`, `studio`.
- Caminhos são relativos ao arquivo de config, não ao diretório de onde se roda o comando.
- `npx prisma` acha o config só da raiz do projeto (ou com `--config`); `pnpm prisma` acha de subdiretórios.
- `env("X")` lança erro se a variável não existe, o que pode quebrar até `prisma generate`; para opcionais a página sugere `process.env`.
- Schema em pasta: a pasta `migrations` fica ao lado do `.prisma` que tem o `datasource`.

```ts
import "dotenv/config";
import { defineConfig, env } from "prisma/config";
export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  datasource: { url: env("DATABASE_URL") },
});
```

## Generator (página de generators, v7)
- `provider = "prisma-client"` e `output` (relativo ao schema.prisma) obrigatórios; gera TypeScript puro em vários arquivos.
- Não lê `.env` em runtime: defina as variáveis você mesmo.
- Importe de `<output>/client` (PrismaClient e tipos), `<output>/models`, `<output>/enums`.
- `moduleFormat`: `esm` ou `cjs`, inferido do ambiente por padrão. `importFileExtension` também inferido.
- Se o tsx falhar com `Cannot find module './internal/class.js'`, a página manda `importFileExtension = "ts"`.

## Driver adapter (PostgreSQL)
- Instalar `@prisma/adapter-pg`; a página de upgrade diz que todo banco agora precisa de adapter.

```ts
const adapter = new PrismaPg({ connectionString: process.env.DATABASE_URL });
const prisma = new PrismaClient({ adapter });
```

- Schema não-public: segundo argumento `{ schema: "mySchema" }`. SSL vai por parâmetros da connection string (`sslmode`: `prefer` padrão, `require`, `disable`).

Não verificado: se o NestJS 11 do projeto (CommonJS ou ESM) exige `moduleFormat` explícito; a página de generators não tem orientação para NestJS. Não verificado: o conflito entre as URLs sem prefixo `v7` e as com prefixo (as sem prefixo podem passar a servir a v8).
