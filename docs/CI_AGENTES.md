# Validação local para agentes (`yarn ci:agent`)

O GitHub Actions pode estar parado por cobrança ([GO_LIVE.md](GO_LIVE.md) §2) e vários agentes dividem uma máquina de
~8 GB: sem coordenação, dois `jest` ao mesmo tempo travam o notebook. `scripts/ci-agent.sh` é a porta única de
validação: roda o que o CI rodaria, **uma etapa pesada por vez** e só com RAM livre.

## Roteiro de um agente

1. Worktree novo, nunca o checkout principal nem o de outra sessão: `git fetch origin && git worktree add --no-track -b <branch> ../wt-<slug> origin/develop`.
2. Implementar, commitando em passos pequenos.
3. `yarn ci:agent all` (ou só as etapas que importam). Corrija e repita até ficar verde.
4. `git push -u origin <branch>` e `gh pr create` (`Refs #n`, nunca `Closes`; corpo com **Verificado** e **Não verificado**).
5. `yarn ci:agent pr --pr <n>` (confere o corpo) e `yarn ci:agent conflicts --pr <n>` (confere o conflito).
6. Merge só com pedido explícito do usuário.

## Etapas

| Etapa        | O que faz                                                                                                                                            | Pesada? |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| `conflicts`  | simula o merge da branch atual (ou do PR `--pr N`) na `origin/develop`, lista os arquivos e os trechos em conflito, sem alterar nada                 | não     |
| `migrations` | migrations novas vêm depois da última da `develop`; nenhuma existente foi editada, apagada ou renomeada; avisa SQL de risco                          | não     |
| `pr`         | `--pr N`: sem `Closes`/`Fixes`, com `Refs`, seções Verificado/Não verificado, rodapé, sem conflito                                                   | não     |
| `backend`    | `tsc --noEmit`, ESLint dos `.ts` alterados e `jest --findRelatedTests` deles                                                                         | sim     |
| `frontend`   | `scripts/ci-frontend.sh verify`, só se o frontend mudou ([PIPELINE_FRONTEND.md](PIPELINE_FRONTEND.md))                                               | sim     |
| `e2e`        | e2e do `AppModule` sem Postgres nem Redis; o teste de `/status` precisa de Redis real e é aceito como falha, o da rota protegida (401) tem de passar | sim     |
| `full`       | suíte completa do backend (~10 min)                                                                                                                  | sim     |
| `all`        | `conflicts`, `migrations`, `backend`, `frontend`, `e2e` (as que se aplicam); com `--full` inclui `full`                                              | sim     |
| `setup`      | cria os symlinks de `node_modules` e o client do Prisma no worktree                                                                                  | não     |
| `teardown`   | remove os symlinks (sempre antes de `git add`)                                                                                                       | não     |

As etapas pesadas criam os symlinks sozinhas e **removem os que elas criaram** ao terminar; o client do Prisma é gerado
por worktree (o do checkout principal envelhece). `--dry-run` mostra o que rodaria.

## Códigos de saída

`0` tudo certo, `1` alguma etapa falhou, `2` uso errado, `3` nada falhou mas uma etapa foi **bloqueada** por RAM ou fila:
espere e rode de novo.

## Proteção da máquina

- **Fila:** as etapas pesadas pegam `flock` em `/tmp/sil-ci-heavy.lock`; a segunda espera a primeira (até 30 min).
  `CI_AGENT_LOCK` e `CI_AGENT_LOCK_WAIT` mudam o arquivo e a espera.
- **RAM:** recusam rodar com menos de `MIN_FREE_MB` (1500) de memória disponível; `CI_AGENT_FORCE=1` ignora.
- Tudo roda com `nice -n 19` e 1 worker de jest. Não rode `next build` nem o ESLint do frontend inteiro (7 min, 2 GB).
- Medidas na máquina de desenvolvimento: `e2e` 18 s e 1,3 GB; `tsc` do backend ~1 GB.

## O que isto não cobre

Banco real (`schema.prisma` contra o SQL das migrations exige um banco de teste), Redis/BullMQ reais, navegador, revisão
de segurança e o CI de verdade. O texto do PR precisa dizer o que **não** foi verificado: `Verificado` é o que
`yarn ci:agent` realmente rodou. Outras variáveis: `BASE_REF` (padrão `origin/develop`).
