## Why

Existem dois arquivos de make com alvos de mesmo nome que fazem coisas diferentes:

- `Makefile` (37 alvos) e `Makefile.docker` (22 alvos) definem em comum sete alvos: `docker-down`,
  `docker-exec-backend`, `docker-exec-frontend`, `docker-logs`, `docker-ps`, `docker-rebuild` e `docker-up` (confirmado
  com `comm -12` sobre os alvos de cada arquivo).
- Não são duplicatas: no `Makefile`, `docker-*` opera o compose de **produção** (`docker-compose -f
  docker-compose.prod.yml`, via `scripts/prod.sh`); no `Makefile.docker`, o mesmo nome opera o compose de
  **desenvolvimento** (`docker compose` com `docker-compose.yml`). O mesmo `docker-down` derruba ambientes diferentes
  conforme o arquivo, e nenhum inclui o outro.
- O `make` só lê `Makefile`; `Makefile.docker` só roda com `make -f Makefile.docker`. Ele é citado apenas em
  `docs/DOCKER.md:199` ("Convenient make commands"), sem nenhum script, CI ou outro Makefile apontando para ele. Na
  prática o ajuda `make help` mostra só uma metade, e o `docker-help` só existe no arquivo escondido.
- Problemas colaterais na mesma área: `.PHONY` incompleto nos dois arquivos (o `Makefile` lista 9 de 37 alvos); o
  `make help` omite vários alvos (`test-watch`, `test-cov`, `lint-fix`, `format`, `db-*`, `docker-logs-*`, `docker-exec-*`,
  `check-env`, `update-deps`, `audit`, `version`); `docker-exec-*` do `Makefile` usa `bash`, que não existe nas imagens
  alpine de produção; `docs/DEPLOY.md` (linhas 116-117) e `docs/PRODUCTION_SETUP.md` (linhas 66 e 129-133) mandam rodar
  `make docker:up`, `make docker:status` etc., que não são alvos válidos (o alvo é `docker-up`; não existe
  `docker:status`).

Quem sente: quem roda `make docker-up` esperando o ambiente de dev e sobe produção (ou o contrário), e quem copia
comandos da documentação.

## What Changes

- Um único `Makefile` como ponto de entrada; `Makefile.docker` deixa de existir.
- Convenção de nomes explícita por ambiente (decisão em `design.md`): os alvos `docker-*` atuais continuam sendo
  **produção** (a cadeia `deploy`/`full-deploy` e a documentação de deploy dependem deles); os alvos de **dev** vindos do
  `Makefile.docker` ganham o prefixo `dev-` (`dev-docker-up`, `dev-docker-down`, `dev-docker-logs`, ...).
- Nenhum nome de alvo aparece duas vezes. Os aliases curtos do `Makefile.docker` (`up`, `down`, `logs`, `shell-*`) são
  removidos por serem ambíguos entre dev e produção.
- `make help` lista todos os alvos, agrupados (dev, produção/Docker, Docker dev, manutenção); `.PHONY` cobre todos.
- `docs/DOCKER.md`, `docs/DEPLOY.md` e `docs/PRODUCTION_SETUP.md` passam a citar só alvos que existem.
- Fora de escopo: mudar o conteúdo de `scripts/dev.sh` e `scripts/prod.sh`; trocar `docker-compose` (v1) por `docker
  compose` nos alvos de produção; alterar receitas além do necessário para o renome e do `bash` para `sh` nos `exec` de
  produção; `docker-exec-db` com usuário/banco fixos.

## Capabilities

### New Capabilities
- `make-targets`: um único ponto de entrada para os comandos de make, sem alvo duplicado e com `make help` coerente.

### Modified Capabilities
<!-- nenhuma -->

## Impact

- `Makefile` (novos alvos `dev-docker-*`, `.PHONY`, `help`), `Makefile.docker` (removido).
- `docs/DOCKER.md` (linha 199 e menções a comandos), `docs/DEPLOY.md`, `docs/PRODUCTION_SETUP.md`.
- `README.md` já aponta para `make help` e continua válido.
- Mudança de interface para quem usa `make -f Makefile.docker <alvo>`: o equivalente passa a ser `make dev-<alvo>`. Sem
  migração de dados nem env.
- Os alvos precisam ser verificados no WSL/Linux (`make` não está instalado no Windows host).
