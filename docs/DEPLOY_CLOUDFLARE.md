# Deploy: frontend na Cloudflare Workers

O frontend (Next.js, OpenNext + Wrangler) roda no Worker **`sil-frontend`**. O backend é publicado à parte (AWS, ver
[DEPLOY_AWS.md](DEPLOY_AWS.md), ou o Docker Compose de [DEPLOY.md](DEPLOY.md)).

Dois caminhos publicam o frontend:

1. **Contínuo (padrão): Workers Builds.** A Cloudflare builda e publica a cada push na `main` e gera uma versão de prévia
   para as outras branches e PRs. Roda na infraestrutura da Cloudflare, então **não gasta minutos do GitHub Actions**
   (que está parado por cobrança, ver [GO_LIVE.md](GO_LIVE.md) §2). Seção "Deploy contínuo" abaixo.
2. **Manual (reserva):** `yarn deploy:frontend` na sua máquina, ou o workflow **Deploy Frontend (Cloudflare)**
   (`.github/workflows/deploy.yml`, só `workflow_dispatch`). Use quando o Workers Builds estiver fora do ar.

Arquivos: `packages/frontend/wrangler.jsonc`, `packages/frontend/open-next.config.ts`, `scripts/deploy-frontend.sh`,
`.github/workflows/deploy.yml` e o script `deploy:cf` de `packages/frontend/package.json`
(`@opennextjs/cloudflare` e `wrangler` já estão nas devDependencies).

## Pré-requisitos

- Conta Cloudflare.
- Backend no ar em `https://api.<dominio>`, com TLS.
- Um domínio comum (`app.<dominio>` e `api.<dominio>`): o cookie de login é `sameSite: strict`, então front e API
  precisam ser o mesmo site. No backend, `FRONTEND_URL=https://app.<dominio>` (CORS e links de e-mail) e
  `TRUST_PROXY_HOPS` igual ao número de proxies na frente dele (ex.: 1 para um load balancer da AWS).

## Primeiro deploy (manual, uma vez)

Já feito: o Worker `sil-frontend` existe e está em `https://sil-frontend.odilon123c.workers.dev`, publicado com
`NEXT_PUBLIC_API_URL=https://api.example.com` (provisória: as páginas públicas abrem, login e dados não funcionam até
existir a API real). Para repetir em outra conta:

1. **Worker**: o `name` de `packages/frontend/wrangler.jsonc` é o nome do Worker (`sil-frontend`).
2. **Login local**: `npx wrangler login` (dentro de `packages/frontend`).
3. **Deploy**: com `NEXT_PUBLIC_API_URL=https://api.<dominio>` exportada, `yarn deploy:frontend`. A variável é embutida
   no build; o script recusa vazia ou `localhost` e avisa se for a provisória ou não usar `https`.
   `bash scripts/deploy-frontend.sh --dry-run` mostra os passos; `--check` só valida a variável.
4. **Domínio**: no painel da Cloudflare, adicione `app.<dominio>` como Custom Domain do Worker.

## Deploy contínuo (Workers Builds)

Fluxo: `feature/*` → `develop` → `release/*` → `main` ([GIT_FLOW.md](GIT_FLOW.md)). Um push na `main` roda o build e
publica em produção; qualquer outra branch ou PR gera só uma **versão** (prévia), sem trocar a produção.

### Configuração no painel (ação humana)

Workers & Pages → **sil-frontend** → Settings → Builds → conectar o repositório `odilonskt/SIL` (app da Cloudflare no
GitHub com acesso a esse repositório):

| Campo                                | Valor                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| Production branch                    | `main`                                                                              |
| Root directory                       | `packages/frontend`                                                                 |
| Build command                        | `bash ../../scripts/deploy-frontend.sh --check && yarn opennextjs-cloudflare build` |
| Deploy command                       | `yarn opennextjs-cloudflare deploy`                                                 |
| Non-production branch deploy command | `yarn opennextjs-cloudflare upload`                                                 |

Build variables and secrets (valem para todos os builds):

| Variável              | Valor                                                                                                                                                                                                                      |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_URL` | `https://api.<dominio>`. Embutida no bundle. O `--check` do Build command **reprova o build** se estiver vazia ou em `localhost` (senão o `next build` publicaria `http://localhost:3001`) e só avisa se for a provisória. |
| `NODE_VERSION`        | `22` (a mesma do CI e dos Dockerfiles)                                                                                                                                                                                     |

O Worker conectado precisa se chamar igual ao `name` do `wrangler.jsonc` (`sil-frontend`); a Cloudflare recusa o build se
os nomes divergirem.

### Pegadinhas

- **Integração antiga.** Enquanto o repositório estiver ligado a um Worker chamado `sil` que não existe, todo commit
  mostra o check vermelho `Workers Builds: sil` ("This Worker does not exist on your account"). Não é erro de código.
  Reconecte o repositório ao `sil-frontend` e remova a conexão com `sil`. O check passa a se chamar
  `Workers Builds: sil-frontend`: se algum dia ele for "check obrigatório" da branch, troque o nome lá.
- **Prévias são só visuais.** A variável é uma só para todos os builds, então a prévia aponta para a API de produção, e o
  cookie `sameSite: strict` não acompanha o domínio `*.workers.dev`: o login não funciona nela.
- **`main` precisa de proteção de branch** (GO_LIVE §2). Sem ela, um push direto na `main` publica em produção.
- Cada build consome minutos da Cloudflare, inclusive os de PRs só de backend. Os _build watch paths_ do painel podem
  limitar o build a `packages/frontend/**` e ao `yarn.lock` (confira na tela se o caminho é relativo à raiz do
  repositório ou ao Root directory antes de usar).

### Conferir depois de publicar

```bash
curl -fsS -o /dev/null -w '%{http_code}\n' https://sil-frontend.odilon123c.workers.dev/        # 200
curl -fsS -o /dev/null -w '%{http_code}\n' https://sil-frontend.odilon123c.workers.dev/login   # 200
```

Ou, de uma vez: `yarn smoke:frontend https://sil-frontend.odilon123c.workers.dev`. Com a API real no ar, faça também o
login completo em `https://app.<dominio>`. Visão do pipeline inteiro: [PIPELINE_FRONTEND.md](PIPELINE_FRONTEND.md).

## Reserva: deploy pelo GitHub Actions

Para usar o workflow **Deploy Frontend (Cloudflare)** (Settings > Environments > `production`, com aprovação
obrigatória; hoje o ambiente existe sem regra de aprovação):

- `CLOUDFLARE_API_TOKEN`: token só com _Workers Scripts: Edit_ (conta) e, se usar rota/domínio customizado,
  _Workers Routes: Edit_ da zona.
- `CLOUDFLARE_ACCOUNT_ID` como secret.
- Variável (não secret): `NEXT_PUBLIC_API_URL`.

Depois rode o workflow manualmente (Actions > Run workflow). Ele publica o Worker `sil-frontend`, o mesmo do Workers
Builds: o último deploy vence.

## Rollback

- Painel: Workers & Pages → `sil-frontend` → Deployments → versão anterior → **Rollback**.
- Linha de comando: `cd packages/frontend && npx wrangler rollback` (e `npx wrangler deployments list` para ver as
  versões).
- O Workers Builds publica de novo no próximo push na `main`: **reverta o commit** também, senão a versão com problema
  volta.
