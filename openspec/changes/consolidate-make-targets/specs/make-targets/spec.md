## ADDED Requirements

### Requirement: Um único ponto de entrada para os comandos de make
O repositório SHALL ter um único arquivo de make, o `Makefile`, e SHALL NOT ter `Makefile.docker`. Nenhum alvo SHALL ser
definido mais de uma vez, e nenhum arquivo ou documento SHALL referenciar `Makefile.docker` ou `make -f`.

#### Scenario: Arquivo único
- **WHEN** o desenvolvedor roda `ls Makefile*`
- **THEN** a saída é apenas `Makefile`

#### Scenario: Nenhum alvo duplicado
- **WHEN** o desenvolvedor roda `grep -hoE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile | sed 's/:.*//' | sort | uniq -d`
- **THEN** a saída é vazia

#### Scenario: Nenhuma referência ao arquivo removido
- **WHEN** o desenvolvedor roda `grep -rn "Makefile.docker\|make -f" . --include=*.md --include=*.sh --include=*.yml --include=Makefile --exclude-dir=node_modules --exclude-dir=.git --exclude-dir=archive --exclude-dir=graphify-out --exclude-dir=openspec`
- **THEN** a saída é vazia

### Requirement: Alvos de Docker identificam o ambiente pelo nome
Os alvos `docker-*` SHALL operar o compose de produção (`docker-compose.prod.yml`) e os alvos de Docker de
desenvolvimento SHALL ter o prefixo `dev-docker-` e operar o `docker-compose.yml`. Os sete nomes antes comuns aos dois
arquivos (`docker-down`, `docker-exec-backend`, `docker-exec-frontend`, `docker-logs`, `docker-ps`, `docker-rebuild`,
`docker-up`) SHALL existir uma única vez, como produção, cada um com o equivalente `dev-docker-*`.

#### Scenario: Produção e dev apontam para compose diferentes
- **WHEN** o desenvolvedor roda `make -n docker-up` e `make -n dev-docker-up` (em WSL/Linux)
- **THEN** o primeiro executa `scripts/prod.sh docker:up` (compose de produção) e o segundo `docker compose up -d` sem `-f docker-compose.prod.yml`

#### Scenario: Os sete nomes têm par dev
- **WHEN** o desenvolvedor roda `for t in down exec-backend exec-frontend logs ps rebuild up; do make -n docker-$t dev-docker-$t CMD=true >/dev/null || echo FALHOU $t; done`
- **THEN** não imprime `FALHOU`

#### Scenario: Exec de produção usa shell existente na imagem
- **WHEN** o desenvolvedor roda `make -n docker-exec-backend`
- **THEN** o comando usa `sh` (as imagens de produção são alpine, sem `bash`)

### Requirement: Não há aliases curtos sem ambiente
Os aliases `up`, `down`, `logs`, `shell-backend` e `shell-frontend` SHALL NOT existir no `Makefile`, para que nenhum
comando de Docker deixe o ambiente implícito.

#### Scenario: Sem aliases ambíguos
- **WHEN** o desenvolvedor roda `make -n up` (e o mesmo com `down`, `logs`, `shell-backend`, `shell-frontend`)
- **THEN** o make responde `No rule to make target`

### Requirement: `make help` é completo e coerente
O alvo `help` SHALL listar todos os alvos públicos do `Makefile`, agrupados e com o ambiente explícito (produção versus
dev), e `.PHONY` SHALL declarar todos os alvos que não geram arquivo.

#### Scenario: Todo alvo aparece no help
- **WHEN** o desenvolvedor compara os alvos definidos (`grep -oE '^[a-zA-Z0-9_.-]+:($|[^=])' Makefile | sed 's/:.*//' | grep -v PHONY | sort -u`) com os citados em `make help`
- **THEN** não há alvo definido que falte no help, nem alvo citado no help que não exista

#### Scenario: PHONY completo
- **WHEN** o desenvolvedor roda `make -n` para cada alvo do `.PHONY` e para cada alvo definido
- **THEN** todo alvo definido está no `.PHONY` e nenhum alvo é tratado como arquivo existente ("is up to date")

#### Scenario: Help deixa claro o ambiente
- **WHEN** o desenvolvedor roda `make help`
- **THEN** a saída separa "Docker produção" (`docker-*`) de "Docker desenvolvimento" (`dev-docker-*`)

### Requirement: A documentação cita apenas alvos que existem
Os documentos que mencionam comandos `make` SHALL usar nomes de alvos válidos do `Makefile`; sintaxes com dois-pontos como
`make docker:up` SHALL NOT aparecer.

#### Scenario: Sem alvos com dois-pontos
- **WHEN** o desenvolvedor roda `grep -rnE "make [a-z-]+:[a-z]" docs README.md --include=*.md --exclude-dir=archive`
- **THEN** a saída é vazia

#### Scenario: Todo make citado resolve
- **WHEN** o desenvolvedor extrai os `make <alvo>` de `README.md` e `docs/` (exceto `archive`) e roda `make -n <alvo>` para cada
- **THEN** nenhum falha com `No rule to make target`
