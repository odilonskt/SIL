## ADDED Requirements

### Requirement: O Compose de staging SHALL ser isolado de dev e produção
`docker-compose.staging.yml` SHALL declarar rede, volumes e nomes de container próprios, nenhum compartilhado com
`docker-compose.yml` (dev) ou `docker-compose.prod.yml` (produção), e SHALL NOT ser um arquivo de override
(`docker-compose.override.yml` ou `-f docker-compose.prod.yml -f ...`): é um arquivo completo, usável sozinho com
`-f docker-compose.staging.yml`.

#### Scenario: Nomes de rede e volume exclusivos de staging
- **WHEN** o operador roda `docker compose -f docker-compose.staging.yml config --format json` e lista
  `networks`/`volumes`
- **THEN** todo nome retornado contém `staging` e nenhum coincide com `projeto-network`, `postgres_data`,
  `redis_data` (dev) nem `feedback-network`, `postgres_data` (produção)

#### Scenario: Compose de staging sobe sozinho
- **WHEN** o operador roda `docker compose -f docker-compose.staging.yml config -q` com as variáveis obrigatórias
  definidas (`POSTGRES_PASSWORD`, `JWT_SECRET`)
- **THEN** o comando sai com código `0`, sem depender de nenhum outro arquivo `docker-compose*.yml`

### Requirement: Postgres e Redis de staging SHALL NOT publicar porta no host, e segredos SHALL ser obrigatórios
Os serviços `postgres` e `redis` de `docker-compose.staging.yml` SHALL NOT ter a chave `ports`. `POSTGRES_PASSWORD` e
`JWT_SECRET` SHALL ser exigidos via `${VAR:?mensagem}` (sem valor default), tanto no `environment` do serviço quanto
em qualquer URL de conexão que os contenha.

#### Scenario: Sem porta de banco ou cache publicada
- **WHEN** o operador roda `docker compose -f docker-compose.staging.yml config --format json` (com as variáveis
  obrigatórias de teste) e inspeciona `services.postgres.ports` e `services.redis.ports`
- **THEN** ambos são `null`/ausentes

#### Scenario: Subir sem senha falha com mensagem clara
- **WHEN** o operador roda `docker compose -f docker-compose.staging.yml config` sem `POSTGRES_PASSWORD` nem
  `JWT_SECRET` no ambiente
- **THEN** o comando falha (código diferente de `0`) com mensagem citando a variável obrigatória ausente

### Requirement: As portas padrão de staging SHALL NOT colidir com as de dev ou produção
Os serviços publicados em staging (`backend`, `frontend`, e `nginx` quando ativado pelo profile) SHALL usar, por
padrão, portas de host diferentes das usadas por `docker-compose.yml` (3000, 3001, 5433, 6379, 9229) e por
`docker-compose.prod.yml` (3000, 3001, 5432, 80, 443), todas sobrepuníveis por variável de ambiente.

#### Scenario: Os três compose sobem ao mesmo tempo sem conflito de porta
- **WHEN** o operador roda `docker compose config --format json`, `docker compose -f docker-compose.prod.yml config
  --format json` (com segredos de teste) e `docker compose -f docker-compose.staging.yml config --format json` (idem)
  e junta todos os `services.*.ports[*].published`
- **THEN** não há nenhum valor repetido entre os três conjuntos

### Requirement: Backend e frontend de staging SHALL rodar a imagem publicada pelo CI, com fallback de build local
Os serviços `backend` e `frontend` de `docker-compose.staging.yml` SHALL declarar `image` apontando para a tag
`:staging` publicada em `ghcr.io` pelo workflow de staging, e também `build` com o mesmo Dockerfile/alvo
(`target: production`) usado em produção, para permitir build local sem depender do registry.

#### Scenario: Build local funciona sem o workflow
- **WHEN** o operador roda `docker compose -f docker-compose.staging.yml build backend frontend` com acesso só ao
  repositório local (sem pull de `ghcr.io`)
- **THEN** o build conclui com sucesso usando `packages/backend/Dockerfile` e `packages/frontend/Dockerfile`, estágio
  `production`

#### Scenario: Healthcheck não depende de `curl`
- **WHEN** o desenvolvedor roda `grep -n curl docker-compose.staging.yml`
- **THEN** a saída é vazia (healthchecks usam `wget`, presente na imagem `node:22-alpine`)

### Requirement: O workflow de staging SHALL disparar em push para `develop` e nunca mergear ou aprovar PR
`.github/workflows/staging.yml` SHALL ter `on.push.branches` contendo `develop`, e nenhum job SHALL conter `gh pr
merge`, `gh pr review --approve`, nem qualquer chamada de API que aprove ou mergeie um Pull Request.

#### Scenario: Gatilho correto
- **WHEN** alguém roda `python3 -c "import yaml; d=yaml.safe_load(open('.github/workflows/staging.yml')); print(d[True]['push']['branches'])"` (a chave `on` é lida como booleano `True` pelo PyYAML 1.1)
- **THEN** a lista contém `develop`

#### Scenario: Nenhum passo mergeia ou aprova PR
- **WHEN** alguém roda `grep -niE "pr merge|pr review|merge-pull-request|approve" .github/workflows/staging.yml`
- **THEN** a saída é vazia

### Requirement: O build e a validação do compose SHALL rodar mesmo sem os segredos de deploy configurados
Os jobs que validam `docker compose -f docker-compose.staging.yml config -q` e que buildam/publicam as imagens
`backend`/`frontend` em `ghcr.io` SHALL NOT depender de `STAGING_HOST` nem `STAGING_SSH_KEY`, e SHALL concluir com
sucesso num push em `develop` mesmo que esses secrets não existam no repositório.

#### Scenario: Workflow sem os secrets de deploy ainda builda e valida
- **WHEN** o repositório não tem `STAGING_HOST`/`STAGING_SSH_KEY` configurados e alguém faz push em `develop`
- **THEN** os jobs de validação do compose e de build das imagens terminam com sucesso, e o job de deploy aparece
  como pulado (`skipped`), sem falhar o workflow inteiro

### Requirement: O deploy por SSH SHALL ser condicional à presença dos secrets, com mensagem clara quando ausentes
O job de deploy de `staging.yml` SHALL rodar somente quando `STAGING_HOST` e `STAGING_SSH_KEY` estiverem definidos
nos secrets do repositório; caso contrário, um passo anterior SHALL emitir uma mensagem (`::warning::` ou equivalente)
explicando que o deploy foi pulado por falta de configuração, citando `docs/STAGING.md`.

#### Scenario: Secrets ausentes geram aviso e pulam o deploy
- **WHEN** `STAGING_HOST` não está definido e o workflow roda
- **THEN** o job `check-staging-secrets` (ou equivalente) grava `configured=false` em `GITHUB_OUTPUT` e emite um
  aviso citando `docs/STAGING.md`; o job `deploy-staging` não executa nenhum passo (condição `if` falsa)

#### Scenario: Secrets presentes habilitam o deploy
- **WHEN** `STAGING_HOST` e `STAGING_SSH_KEY` estão definidos
- **THEN** o job `check-staging-secrets` grava `configured=true` e o job `deploy-staging` executa

### Requirement: A documentação SHALL mapear `develop` para staging e deixar o merge manual explícito
`docs/STAGING.md` SHALL existir e descrever o fluxo (push em `develop` → build → validação → deploy condicional),
quem provisiona o quê (humano vs. CI) e a lista de secrets. `docs/GIT_FLOW.md` SHALL mapear `develop` → staging e
`main`/tags `v*` → produção. `docs/DEPLOY.md` e `docs/README.md` SHALL referenciar `docs/STAGING.md`. Toda menção ao
workflow de staging nesses documentos SHALL declarar que o merge para `main` e `develop` continua manual.

#### Scenario: Doc de staging existe e cita os secrets
- **WHEN** alguém roda `grep -n "STAGING_HOST\|STAGING_SSH_KEY" docs/STAGING.md`
- **THEN** ambos aparecem, com a explicação de onde configurá-los

#### Scenario: GIT_FLOW.md mapeia as duas branches
- **WHEN** alguém roda `grep -n "staging" docs/GIT_FLOW.md`
- **THEN** há uma linha associando `develop` a staging (distinta da linha de `main`/produção)

#### Scenario: Merge continua manual, documentado
- **WHEN** alguém roda `grep -rn "merge manual\|sempre manual" docs/STAGING.md`
- **THEN** a frase aparece, deixando explícito que nenhum workflow desta change aprova ou mergeia PR

#### Scenario: Índice e guia de deploy apontam para o novo doc
- **WHEN** alguém roda `grep -n "STAGING.md" docs/README.md docs/DEPLOY.md`
- **THEN** ambos os arquivos têm pelo menos uma ocorrência
