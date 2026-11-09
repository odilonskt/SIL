# Deploy: frontend na Cloudflare Workers

Comando: `yarn deploy:frontend` (OpenNext + Wrangler). O backend é publicado à parte (AWS, ou o Docker
Compose de [DEPLOY.md](DEPLOY.md)). Nada aqui roda sozinho: os passos abaixo são manuais.

Arquivos: `packages/frontend/wrangler.jsonc`, `packages/frontend/open-next.config.ts`, `scripts/deploy-frontend.sh`,
`.github/workflows/deploy.yml` e o script `deploy:cf` de `packages/frontend/package.json`
(`@opennextjs/cloudflare` e `wrangler` já estão nas devDependencies).

## Pré-requisitos

- Conta Cloudflare.
- Backend no ar em `https://api.<dominio>`, com TLS.
- Um domínio comum (`app.<dominio>` e `api.<dominio>`): o cookie de login é `sameSite: strict`, então front e API
  precisam ser o mesmo site. No backend, `FRONTEND_URL=https://app.<dominio>` (CORS e links de e-mail) e
  `TRUST_PROXY_HOPS` igual ao número de proxies na frente dele (ex.: 1 para um load balancer da AWS).

## Passos manuais, em ordem

1. **Worker**: troque `"name": "change-me-frontend"` em `packages/frontend/wrangler.jsonc` pelo nome do Worker.
2. **Login local**: `npx wrangler login` (dentro de `packages/frontend`).
3. **Primeiro deploy**: com `NEXT_PUBLIC_API_URL=https://api.<dominio>` exportada, `yarn deploy:frontend`. A variável
   é embutida no build; o script recusa vazia ou `localhost`. `bash scripts/deploy-frontend.sh --dry-run` mostra os
   passos.
4. **Domínio**: no painel da Cloudflare, adicione `app.<dominio>` como Custom Domain do Worker.
5. **Deploy pelo GitHub** (Settings > Environments > `production`, com aprovação obrigatória):
   - `CLOUDFLARE_API_TOKEN`: token só com *Workers Scripts: Edit* (conta) e, se usar rota/domínio customizado,
     *Workers Routes: Edit* da zona.
   - `CLOUDFLARE_ACCOUNT_ID` como secret.
   - Variável (não secret): `NEXT_PUBLIC_API_URL`.
   Depois rode o workflow **Deploy Frontend (Cloudflare)** manualmente (Actions > Run workflow).

## Rollback

`npx wrangler rollback` (dentro de `packages/frontend`) volta à versão anterior do Worker; ou reverta o commit e rode o
deploy de novo.
