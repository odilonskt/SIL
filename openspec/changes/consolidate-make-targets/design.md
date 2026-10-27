## Context

Dois arquivos definem alvos com o mesmo nome para ambientes diferentes. Unificar em um só arquivo exige decidir como os
nomes colidentes convivem: nenhum dos dois conjuntos pode simplesmente "ganhar" sem mudar o significado de um comando
existente.

## Decisions

### Decisão: prefixo `dev-` nos alvos de Docker de desenvolvimento; `docker-*` fica em produção

`docker-up`, `docker-down`, `docker-logs`, `docker-ps`, `docker-rebuild`, `docker-exec-*` continuam operando o compose
de produção. Os equivalentes de desenvolvimento (que usam `docker-compose.yml`) passam a `dev-docker-up`,
`dev-docker-down`, `dev-docker-logs`, `dev-docker-ps`, `dev-docker-rebuild`, `dev-docker-exec-backend`,
`dev-docker-exec-frontend`, mais os alvos exclusivos do `Makefile.docker` com o mesmo prefixo (`dev-docker-backend-logs`,
`dev-docker-shell-backend`, `dev-docker-clean`, ...). `docker-help` é absorvido pelo `help`.

Por que esta: a cadeia `deploy`/`full-deploy` e `docs/DEPLOY.md`/`docs/PRODUCTION_SETUP.md` dependem dos nomes `docker-*`
de produção; o `Makefile.docker` não é lido pelo `make` padrão e só é citado em `docs/DOCKER.md`, então renomear o lado dev
quebra menos. O prefixo torna o ambiente explícito no nome, evitando subir produção por engano.

### Alternativas descartadas

- **Variável `ENV=dev|prod` nos mesmos alvos (`make docker-up ENV=dev`)**: um único nome por comando, mas o padrão
  silencioso (qual ambiente quando `ENV` falta?) repete o risco atual, e as receitas viram condicionais mais difíceis de
  ler e verificar.
- **Dev ganha o nome curto `docker-*`, produção vira `prod-docker-*`**: é a convenção mais natural para quem desenvolve,
  mas muda o significado de comandos que hoje fazem deploy e que a documentação e o `deploy` usam.
- **Manter os dois arquivos e fazer `Makefile` incluir `Makefile.docker`**: não resolve a colisão (o `include` redefine
  alvos e o `make` avisa "overriding recipe") e mantém dois lugares para editar.

## Risks / Trade-offs

- Quem usava `make -f Makefile.docker docker-up` precisa passar a usar `make dev-docker-up`; mitigado por ser um uso
  só documentado em uma linha de `docs/DOCKER.md`.
- Com o prefixo, `make docker-up` continua sendo produção: a ajuda e a documentação devem dizer isso claramente.

## Migration Plan

Mesmo PR: mover os alvos para o `Makefile` com o novo nome, remover `Makefile.docker`, atualizar docs. Reversão:
`git revert`.
