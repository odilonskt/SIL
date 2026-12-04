---
name: worktree-leve
description: Criar, usar e remover um git worktree do SIL no Windows sem rodar yarn install, com junctions de node_modules. Use ao abrir worktree para PR paralelo, quando commit falha por falta de node_modules ou antes de git worktree remove.
---

Worktree nova não tem `node_modules`; o hook `commit-msg` precisa dele e `yarn install` pesa na RAM. Use junctions
para o `node_modules` do checkout principal (`<main>` = a pasta que já tem tudo instalado).

## Criar
1. `git worktree add ../wt-<nome> -b <prefixo>/<descricao> origin/develop` e `git branch --unset-upstream`.
2. Junctions, na worktree (três lugares: a backend usa nohoist):
   `cmd.exe //c "mklink /J node_modules <main>\node_modules"`, e o mesmo em `packages/backend` e `packages/frontend`
   apontando para as pastas homônimas de `<main>`. O git ignora.
3. Prisma: `prisma generate` precisa de uma `DATABASE_URL` qualquer **na linha de comando** (não leia `.env`).

## Usar
- Frontend: o Turbopack não compila com junction (`next dev` dá 500, "Could not find the Next.js package").
  Use `node ../../node_modules/next/dist/bin/next dev --webpack -p 3000`.
- `tsc` do frontend: apague `packages/frontend/.next` antes; tipos gerados velhos dão falso erro.
- Commit: valide a mensagem como na skill `commit-pr`; sem `.husky/_` o hook não roda.
- Testes pesados: skill `teste-leve`.

## Remover (ordem importa)
1. `cmd.exe //c "rmdir node_modules"` nos **três** lugares. `rmdir` desfaz só a junction.
2. Só então `git worktree remove ../wt-<nome>`.
Pular o passo 1 e remover com `--force` pode apagar o `node_modules` real do `<main>`. Se já aconteceu, `yarn install
--frozen-lockfile --ignore-engines` no `<main>` (Node local pode ser menor que o `engines` de alguma dependência).

## Não faça
Dar push ou abrir PR sem o usuário pedir; trocar de branch no checkout principal (outra sessão pode estar nele).
