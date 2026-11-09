## ADDED Requirements

### Requirement: Uma única versão maior de Postgres em dev, CI e produção
`docker-compose.yml` (dev), `docker-compose.prod.yml` (produção) e todo workflow de `.github/workflows/` que sobe um
serviço `postgres` SHALL usar a mesma versão maior da imagem `postgres`. A versão escolhida é **15**, já usada em
produção; o ambiente de dev desce de 16 para 15 em vez de produção subir, porque subir a versão de um volume de
dados real exige um plano de migração de dados que esta change não cobre.

#### Scenario: Uma única versão maior em todos os arquivos
- **WHEN** o desenvolvedor roda `grep -rn "image: postgres\|postgres:1" docker-compose*.yml .github/workflows`
- **THEN** toda ocorrência usa a mesma versão maior (`15`)

### Requirement: O CI de deploy do backend exercita as migrations versionadas
`.github/workflows/backend-deploy.yml` SHALL rodar `prisma migrate deploy` (não `prisma db push`) para preparar o
schema de teste, exercitando o mesmo caminho usado em produção.

#### Scenario: Nenhum workflow usa `db push`/`prisma:push` para preparar schema de CI
- **WHEN** o desenvolvedor roda `grep -n "prisma:push\|db push" .github/workflows/*.yml`
- **THEN** o comando não retorna nenhuma linha

### Requirement: `docker-compose.prod.yml` pode rodar a partir de uma imagem publicada
Um arquivo de override opcional SHALL permitir substituir o `backend.build` de `docker-compose.prod.yml` por uma
imagem publicada no GHCR (`ghcr.io/<repo>-backend:<tag>`), sem alterar o comportamento padrão (que continua
buildando do código-fonte quando o override não é usado).

#### Scenario: Override troca build por imagem publicada
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml -f docker-compose.prod.image.yml config`
  com `BACKEND_IMAGE=ghcr.io/odilonskt/projeto-feedback-prod-backend:v1.2.3` no ambiente
- **THEN** o serviço `backend` no config renderizado tem `image: ghcr.io/odilonskt/projeto-feedback-prod-backend:v1.2.3`
  e não tem a chave `build`

#### Scenario: Sem o override, o comportamento atual continua
- **WHEN** o desenvolvedor roda `docker compose -f docker-compose.prod.yml config`
- **THEN** o serviço `backend` continua com `build.context`/`build.dockerfile`, sem `image`

### Requirement: Rollback manual documentado
`docs/DEPLOY.md` SHALL descrever como apontar `BACKEND_IMAGE` para uma tag ou digest anterior conhecido e reiniciar
o stack com o override de imagem, como procedimento de rollback manual.

#### Scenario: Passo a passo de rollback existe
- **WHEN** o desenvolvedor lê `docs/DEPLOY.md`
- **THEN** encontra uma seção descrevendo `BACKEND_IMAGE=<tag-anterior>` com o comando de `up -d` usando o override
