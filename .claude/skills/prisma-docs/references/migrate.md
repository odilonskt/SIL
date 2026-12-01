# Prisma Migrate (v7)

Fontes (todas v7):
- https://www.prisma.io/docs/orm/prisma-migrate/workflows/development-and-production
- https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/shadow-database
- https://www.prisma.io/docs/orm/v7/prisma-migrate/understanding-prisma-migrate/migration-histories
- https://www.prisma.io/docs/orm/v7/prisma-migrate/workflows/baselining
- https://www.prisma.io/docs/orm/v7/reference/prisma-cli-reference

## migrate dev (só desenvolvimento)
- Reaplica o histórico no shadow database, detecta drift (migration editada/apagada ou mudança manual no schema do banco), gera a nova migration, aplica no banco de dev e atualiza `_prisma_migrations`.
- Pede reset quando o histórico conflita ou o banco divergiu. Aviso literal: nunca usar em produção.
- Em ambiente não interativo (CI), um aviso de perda de dados faz o comando sair com erro e não criar migration.
- Opções: `--name/-n`, `--create-only` (cria sem aplicar; funciona também sem mudança de schema, gerando migration vazia), `--url` (7.2.0+), `--config`.
- Na v7 não roda `generate` nem seed (`--skip-generate` e `--skip-seed` foram removidos).

## migrate deploy (produção e testes)
- Aplica as migrations pendentes e cria o banco se não existir; deve rodar em pipeline de CI/CD. A página não recomenda rodar localmente contra produção.
- Avisa se uma migration já aplicada foi modificada. NÃO avisa de migration aplicada ausente, não detecta drift, não faz reset, não gera artefatos, não usa shadow database.
- `deploy`, `dev` e `resolve` usam advisory lock com timeout de 10 s, não configurável; se estourar, rode de novo. Desligar: variável `PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK` (desde 5.3.0).

## migrate resolve e migrate status
- `migrate resolve --applied <nome>` ou `--rolled-back <nome>` (um dos dois). A página da CLI diz que só funciona em migration que falhou (em sucesso dá erro); mesmo assim o guia de baselining usa `--applied` em migration ainda não registrada.
- `migrate status` compara `prisma/migrations` com `_prisma_migrations`; sai com código 1 se: erro de conexão, migrations não aplicadas, histórico local divergente, tabela de migrations ausente ou migrations falhas (desde 4.3.0).
- Códigos relacionados (error reference): `P3009` há migrations falhas no alvo, bloqueando novas; `P3018` uma migration falhou ao aplicar; `P3006` falhou no shadow database; `P3014` não conseguiu criar o shadow database; `P3019` provider diferente do `migration_lock.toml`; `P3005` schema não vazio (a página indica baselining).

## Shadow database
- Banco temporário que o Migrate cria e apaga sozinho; usado por `migrate dev` e por `migrate diff` com `--from-migrations`/`--to-migrations`. Não é usado por `deploy` nem `resolve`; "não é necessário em produção".
- Em nuvem sem permissão para criar bancos: crie um shadow dedicado e ponha a URL em `shadowDatabaseUrl` dentro de `datasource` do `prisma.config.ts` (v7; na v6 ficava no schema).
- Não use a mesma URL em `url` e `shadowDatabaseUrl`: pode apagar todos os dados.
- PostgreSQL: o usuário precisa ser superuser ou ter `CREATEDB`.
- Sem querer migration (protótipo em nuvem): `prisma db push`.

## Histórico e edição de migrations
- `prisma/migrations/<timestamp>_<nome>/migration.sql` é a "fonte da verdade"; `_prisma_migrations` registra o que rodou. Faça commit da pasta inteira, inclusive `migration_lock.toml`; só o schema não basta e `deploy` não lê o schema.
- Não edite nem apague migration aplicada: `migrate dev` falha e sugere reset; depois do reset o Migrate gera migration para desfazer a edição; `deploy` continua avisando. Correção indicada: restaurar o arquivo/reverter a mudança em vez de resetar.
- Editar antes de aplicar: `migrate dev --create-only`, editar o SQL, rodar `migrate dev` de novo. Motivos: renomear campo (senão vira drop e recriação), inverter 1-1, triggers/procedures.
- Baselining (banco existente, dev): mover a pasta antiga, criar `prisma/migrations/0_init`, `migrate diff --from-empty --to-schema prisma/schema.prisma --script > .../migration.sql`, `migrate resolve --applied 0_init`. Não vale para MongoDB; a página diz que é para banco de dev que pode ser resetado, não produção.
- `migrate reset` (dev): apaga e recria o banco e reaplica tudo; seed só com `db seed`. A CLI bloqueia `reset --force` chamado por agente de IA sem consentimento explícito.
- `db push` não cria migration; `--accept-data-loss` ignora avisos de perda; não roda `generate` (v7).

Não verificado: como o checksum é feito (a página não nomeia o mecanismo); procedimento de produção para `P3009` além de `migrate resolve`; guia de desenvolvimento em equipe (a página só linka).
