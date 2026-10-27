## Why

A cifra que protege credenciais de terceiros e segredos de 2FA em repouso depende de uma chave opcional e fraca, e a
configuração de produção que a alimenta não é consistente. Verificado em `packages/backend`:

- **Chave opcional.** `src/config/env.schema.ts:33` declara `CREDENTIAL_ENCRYPTION_KEY: z.string().optional()`. O
  backend sobe em produção sem ela e só falha quando alguém cadastra um canal ou ativa 2FA
  (`credential-crypto.service.ts:17-25` lança `InternalServerErrorException`).
- **Sem tamanho mínimo.** Qualquer texto, de 1 caractere, vira a "chave" (`scryptSync(secret, salt, 32)`).
- **Salt fixo e constante no código** (`credential-crypto.service.ts:6`, `KEY_DERIVATION_SALT`). Com um segredo de alta
  entropia isso não é uma fraqueza prática, mas com um segredo curto (que o schema aceita) permite pré-computar.
- **Sem versão e sem rotação.** O formato é `iv:tag:dados` em hexadecimal (`:30-36`), sem prefixo. Trocar a chave
  torna ilegíveis todos os dados já gravados, então na prática a chave nunca poderá ser rotacionada (por exemplo, depois
  de um vazamento).
- **`scryptSync` a cada chamada.** `getKey()` (`:17-26`) recalcula o scrypt em toda `encrypt` e `decrypt`. É uma
  função síncrona e cara que **bloqueia o event loop**. Isso ocorre em `auth/two-factor.service.ts:31,53,94`
  (ativação e verificação do TOTP, inclusive o login com 2FA), em cada publicação (`sales-posts.service.ts:304`,
  `campaigns.service.ts:254`), no TikTok Shop e nas tags de marketplace. Quem sente: todos os usuários, em picos de
  publicação ou de login.
- **Configuração de produção divergente.** `docker-compose.prod.yml` (backend, linhas 41-48) não passa
  `CREDENTIAL_ENCRYPTION_KEY`, `FRONTEND_URL`, `API_BASE_URL` nem `REDIS_URL` (só `NODE_ENV`, `APP_PORT`, `DATABASE_URL`,
  `JWT_SECRET`, `JWT_EXPIRATION`, `CORS_ORIGIN` e `LOG_LEVEL`). Sem `FRONTEND_URL` e `API_BASE_URL`, o checkout do Mercado
  Pago, os links de e-mail e os links curtos caem em `http://localhost:3000/3001` (`payments.service.ts:152-153`,
  `affiliate-links.service.ts:100`, `auth.service.ts:385`): em produção, links quebrados.
- **Três nomes para a mesma coisa (CORS).** `main.ts:65-66` (`enableCors`) lê **`FRONTEND_URL`** para o CORS; o compose de produção
  define **`CORS_ORIGIN`** (`:47`); `.env.production.example:21`, `docs/DEPLOY.md`, `docs/ENVIRONMENT_VARIABLES.md` e
  `docs/PRODUCTION_SETUP.md` citam `CORS_ORIGIN`; `packages/backend/.env.example:60`, `.env.docker.example:91` e
  `.env.example:144` (raiz) usam **`CORS_ORIGINS`**. Nenhuma das duas variáveis existe no schema Zod. Quem configura
  `CORS_ORIGIN` em produção acredita ter restringido a origem e não restringiu nada; o CORS efetivo é `FRONTEND_URL`
  ou, ausente, `http://localhost:3000`.
- **Os exemplos não listam o que o backend exige.** `FRONTEND_URL` não aparece em nenhum `.env*.example` do
  repositório; `API_BASE_URL` só em `packages/backend/.env.docker.example:98`; `CREDENTIAL_ENCRYPTION_KEY` existe nos
  exemplos do backend, mas não em `.env.production.example` nem no compose.

**Correções de fato frente ao briefing**: no schema a variável está em `env.schema.ts:33`, não `:36`. O compose de
produção não tem `FRONTEND_URL`, `API_BASE_URL` nem `REDIS_URL` no `backend.environment`, como o briefing disse. A
publicação do Postgres e a senha padrão (`docker-compose.prod.yml:9,11-12`) e o `REDIS_URL` **não** são tratados aqui
(ver coordenação abaixo). Há ainda uma divergência menor registrada e fora de escopo: `main.ts:90` lê `PORT` e o compose
define `APP_PORT` (sem efeito prático, a porta padrão coincide: 3001).

**Coordenação (ler, não duplicar).**
- `fix-prod-compose-runtime` (antes) cria o serviço `redis` e põe `REDIS_URL=redis://redis:6379` no compose; deixa
  "tornar `REDIS_URL` obrigatório em produção no `env.schema.ts`" como fora de escopo, e **esta change o assume** no
  schema Zod. A forma da URL (com senha) é da `harden-compose-network-exposure`.
- `harden-compose-network-exposure` trata as portas publicadas e as senhas de Postgres e Redis; esta change não mexe em
  nenhuma delas. Como as duas editam o mesmo bloco `backend.environment` do `docker-compose.prod.yml` e os mesmos
  `.env*.example`, o grupo 4 daqui (devops) deve ser aplicado **depois** de `fix-prod-compose-runtime` e dos grupos 1-3
  de `harden-compose-network-exposure`.
- `add-specs-for-untested-modules` cria `credential-crypto.service.spec.ts` (ida e volta, IV aleatório, adulteração,
  chave ausente). Esses cenários continuam valendo aqui (a chave só é obrigatória no schema em produção; o serviço
  continua lançando erro quando falta); esta change **estende** esse spec.

## What Changes

- **Chave obrigatória em produção, com 32 bytes ou mais**, validada no Zod (`NODE_ENV=production`). Fora de produção
  continua opcional (o serviço continua recusando operar sem ela).
- **Derivação da chave uma única vez**, no boot (`onModuleInit`); `encrypt` e `decrypt` deixam de chamar `scryptSync`.
- **Formato versionado `v1:`** (`v1:<iv>:<tag>:<dados>`, mesmo AES-256-GCM e IV aleatório de 12 bytes), com **leitura do
  formato antigo** `iv:tag:dados`, e **rotação**: `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` opcional decifra o que foi
  gravado com a chave anterior; novas gravações usam sempre a chave atual. Um script reencripta os dados existentes
  (`User.twoFactorSecret`, `SocialConnection.credential`, `MarketplaceTag.affiliateTag`).
- **Um único nome de variável de CORS: `CORS_ORIGINS`** (lista separada por vírgula), declarada no Zod e usada por
  `main.ts`; `CORS_ORIGIN` e o uso de `FRONTEND_URL` como origem de CORS deixam de existir. Em produção, ausente = o
  backend não sobe (em vez de cair em `localhost`).
- **Em produção, o schema exige as variáveis de que o backend depende** (`CREDENTIAL_ENCRYPTION_KEY`, `REDIS_URL`,
  `FRONTEND_URL`, `API_BASE_URL`, `CORS_ORIGINS`), e o compose de produção e todos os `.env*.example` as trazem.
- Fora de escopo: gerenciador de segredos (KMS/Vault); cifra por envelope; migrar para outro algoritmo; portas e
  senhas do Postgres/Redis (`harden-compose-network-exposure`); o serviço `redis` e o `REDIS_URL` do compose
  (`fix-prod-compose-runtime`); rotação de credenciais já vazadas (`rotate-leaked-env-secrets`); `PORT` x `APP_PORT`.

## Capabilities

### New Capabilities
- `credential-encryption`: chave forte e obrigatória em produção, derivada uma vez, formato versionado com rotação e
  leitura do formato antigo.
- `production-config-consistency`: um só nome para a origem de CORS e todas as variáveis exigidas em produção
  declaradas no schema, no compose e nos exemplos.

### Modified Capabilities
<!-- nenhuma em `openspec/specs/`. Estende o `credential-crypto.service.spec.ts` criado por `add-specs-for-untested-modules`. -->

## Impact

- `packages/backend/src/modules/shared/crypto/credential-crypto.service.ts` (+ `.spec.ts`), novo script
  `packages/backend/scripts/reencrypt-credentials.ts` (e entrada em `package.json`).
- `packages/backend/src/config/env.schema.ts` (+ novo `env.schema.spec.ts`), `packages/backend/src/main.ts`.
- `docker-compose.prod.yml` (`backend.environment`), `.env.production.example`, `.env.example`,
  `packages/backend/.env.example`, `packages/backend/.env.docker.example`.
- `docs/DEPLOY.md`, `docs/ENVIRONMENT_VARIABLES.md`, `docs/PRODUCTION_SETUP.md`, `SECURITY.md` (nome do CORS e
  procedimento de rotação da chave de cifra).
- Sem migration de schema. Duas variáveis novas: `CORS_ORIGINS` (substitui `CORS_ORIGIN`) e
  `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` (opcional). **Atenção, operação:** um deploy com chave de cifra menor que 32 bytes
  deixa de subir; o caminho é definir uma chave nova forte em `CREDENTIAL_ENCRYPTION_KEY`, mover a antiga para
  `CREDENTIAL_ENCRYPTION_KEY_PREVIOUS` (que não passa pela checagem de tamanho), rodar o script de reencriptação e só
  então remover a antiga. Deploys que ainda usam `CORS_ORIGIN` falham no boot com mensagem pedindo o novo nome.
