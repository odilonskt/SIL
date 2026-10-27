# Tasks

Executor: `devops`. `make` não está instalado no Windows host: rodar as verificações em WSL/Linux. Usar `make -n`
(dry-run) nos alvos de Docker; não subir nem derrubar contêineres para validar, e nunca `down -v`.

## 1. Linha de base

- [ ] 1.1 Registrar os alvos antes de mexer. Verificar com `comm -12 <(grep -oE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile | sed 's/:.*//' | sort -u) <(grep -oE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile.docker | sed 's/:.*//' | sort -u)` listando `.PHONY` e os sete alvos em comum (`docker-down`, `docker-exec-backend`, `docker-exec-frontend`, `docker-logs`, `docker-ps`, `docker-rebuild`, `docker-up`)

## 2. Consolidar no `Makefile`

- [ ] 2.1 Mover para o `Makefile` os alvos do `Makefile.docker` com prefixo `dev-`: `dev-docker-up`, `-down`, `-rebuild`, `-ps`, `-logs`, `-backend-logs`, `-frontend-logs`, `-postgres-logs`, `-redis-logs`, `-shell-backend`, `-shell-frontend`, `-shell-postgres`, `-shell-redis`, `-exec-backend`, `-exec-frontend` (com `CMD=`) e `-clean` (mantendo a confirmação). Manter as receitas (`docker compose`, `docker-compose.yml`); não copiar os aliases `up`, `down`, `logs`, `shell-*` nem o `docker-help`. Verificar com `make -n dev-docker-up` imprimindo `docker compose up -d` sem `-f docker-compose.prod.yml`
- [ ] 2.2 Trocar `bash` por `sh` em `docker-exec-backend` e `docker-exec-frontend` (produção, imagens alpine). Verificar com `make -n docker-exec-backend | grep -c " sh"` igual a 1 e `grep -n "exec .* bash" Makefile` vazio
- [ ] 2.3 Reescrever `help` com grupos "Desenvolvimento", "Docker produção (`docker-*`)", "Docker desenvolvimento (`dev-docker-*`)" e "Manutenção", listando todos os alvos públicos, e completar o `.PHONY` com todos os alvos. Verificar com o script de cobertura: `diff <(grep -oE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile | sed 's/:.*//' | grep -v PHONY | sort -u) <(make help | grep -oE 'make [a-z0-9-]+' | awk '{print $2}' | sort -u)` sem diferenças (alvos internos, se houver, ficam fora com prefixo `_`)
- [ ] 2.5 Remover `Makefile.docker` com `git rm Makefile.docker`. Verificar com `ls Makefile*` listando só `Makefile`
- [ ] 2.4 Garantir que não há alvo repetido nem sem regra. Verificar com `grep -hoE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile | sed 's/:.*//' | sort | uniq -d` vazio e `make -n <cada alvo>` (com `CMD=true` onde couber) sem `No rule to make target`

## 3. Documentação

- [ ] 3.1 `docs/DOCKER.md`: trocar a linha ~199 (`Makefile.docker`) por `Makefile` e documentar os alvos `dev-docker-*`. Verificar com `grep -rn "Makefile.docker" . --include=*.md --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=archive --exclude-dir=openspec` vazio
- [ ] 3.2 `docs/DEPLOY.md` (linhas ~116-117) e `docs/PRODUCTION_SETUP.md` (linhas ~66 e ~129-133): `make docker:up` -> `make docker-up`, `docker:down` -> `docker-down`, `docker:logs` -> `docker-logs`, `docker:rebuild` -> `docker-rebuild`, `docker:status` -> `docker-ps`. Verificar com `grep -rnE "make [a-z-]+:[a-z]" docs README.md --include=*.md --exclude-dir=archive` vazio
- [ ] 3.3 Conferir que todo `make <alvo>` citado em `README.md` e `docs/` existe. Verificar com `grep -rhoE "make [a-z][a-z0-9-]*" README.md docs --include=*.md --exclude-dir=archive | sort -u | while read -r _ t; do make -n "$t" CMD=true >/dev/null 2>&1 || echo "SEM REGRA: $t"; done` sem saída

## 4. Validação

- [ ] 4.1 `make help` em WSL/Linux. Verificar visualmente que as seções de produção e dev estão separadas e que o `make -n deploy` continua encadeando `build` e `docker-up` (produção)
- [ ] 4.2 Regressão do compose de dev: `make -n dev-docker-up` equivale ao antigo `Makefile.docker docker-up` (`git show HEAD:Makefile.docker`). Verificar com `diff <(make -n dev-docker-up) <(git show HEAD:Makefile.docker > /tmp/mk.docker && make -n -f /tmp/mk.docker docker-up)` sem diferença de comandos

## Workflow follow-up

`verifier` roda 2.4, 3.3 e 4.2 em WSL; `devops` abre issue `[devops]` para `docker-exec-db` com usuário/banco fixos e
para a migração `docker-compose` v1 -> `docker compose` nos alvos de produção; arquivar a change só após revisão
(`openspec archive`).
