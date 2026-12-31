# Deploy do frontend na Cloudflare (Worker `sil`)

O frontend (Next.js 16 via OpenNext) roda no Worker **`sil`**. O backend fica na AWS ([DEPLOY_AWS.md](DEPLOY_AWS.md)); o desenho
completo está em [ARQUITETURA.md](ARQUITETURA.md).

## Como funciona

- O navegador só fala com o Worker (`https://sil.<subdominio>.workers.dev`). O Worker repassa `/api/v1/*` e `/uploads/*` para a API
  (`API_ORIGIN`, hoje `https://api.sil.odilon.luciano.sh`) por `rewrites` em `packages/frontend/next.config.ts`.
  Motivo: o cookie de login é `sameSite=strict` e `workers.dev` e `luciano.sh` são sites diferentes.
- `NEXT_PUBLIC_API_URL` no build é a **própria URL do Worker** (mesma origem). `API_ORIGIN` é lida só no build.
- `NEXT_PUBLIC_APP_URL` no build também é a URL do Worker: é a base de canonical, sitemap e Open Graph. Sem ela o SEO usa `http://localhost:3000`.
- Arquivos: `packages/frontend/wrangler.jsonc`, `packages/frontend/open-next.config.ts`, job `frontend` de
  `.github/workflows/deploy.yml`.

## Deploy automático com aprovação

Merge na `main` → workflow **Deploy** → job `backend` (aprovação do environment `production`) → job `frontend` (aprovação do
environment `production-frontend`) → fumaça. Manual: Actions → Deploy → Run workflow → `all`, `backend` ou `frontend`.
O interruptor é a variável de repositório `DEPLOY_ENABLED` (`true` liga o automático; sem ela só o manual roda).

## Configuração (uma vez)

1. **Subdomínio `workers.dev`** da conta: abra Workers & Pages no painel da Cloudflare (cria o subdomínio) ou escolha o nome lá.
   A URL do front passa a ser `https://sil.<subdominio>.workers.dev`.
2. **Token da Cloudflare** (My Profile → API Tokens → Create): permissão única **Account → Workers Scripts → Edit**, restrita à sua conta.
3. **GitHub** (environment `production-frontend`, já criado com revisor e só `main`):
   ```bash
   gh secret set CLOUDFLARE_API_TOKEN -R odilonskt/SIL --env production-frontend      # cola o token quando pedir
   gh variable set FRONTEND_URL -R odilonskt/SIL --env production-frontend --body "https://sil.<subdominio>.workers.dev"
   ```
   `CLOUDFLARE_ACCOUNT_ID` (secret) e `API_ORIGIN` (variável do repositório) já estão configurados.
4. **Backend**: `FRONTEND_URL` do ECS (CORS e links de e-mail) passa a ser a URL do Worker: `terraform apply -var='frontend_url=https://sil.<subdominio>.workers.dev'`.
   Login com Google: troque o `GOOGLE_CALLBACK_URL` para `https://sil.<subdominio>.workers.dev/api/v1/auth/google/callback`
   (no backend e no console do Google), senão o cookie é gravado no domínio da API e o login falha.
5. Rode o workflow **Deploy** à mão com alvo `frontend`, aprove, confira. Só depois ligue `DEPLOY_ENABLED=true`.
6. **Análise de usabilidade (opcional, BR-SEC-018):** crie o projeto em [clarity.microsoft.com](https://clarity.microsoft.com),
   ponha o modo de máscara em **Strict** (Settings → Masking) e grave o ID como variável do repositório:
   `gh variable set CLARITY_PROJECT_ID -R odilonskt/SIL --body "<id>"`. O próximo deploy do front liga o aviso de cookies e
   o Clarity (só com consentimento e fora do `/admin` e `/staff`). Sem a variável, nada muda.
7. **Pixels de anúncio (opcional):** grave os IDs como variáveis do repositório:
   `gh variable set META_PIXEL_ID -R odilonskt/SIL --body "<id>"`, e o mesmo para `GOOGLE_ADS_ID` (`AW-...`) e
   `GOOGLE_ADS_CONVERSION_LABEL`. Só rodam com o consentimento de publicidade (separado do Clarity). Deixe as
   conversões otimizadas do Google desligadas e revise o texto de privacidade com um advogado antes de ligar.

## Deploy manual da sua máquina (reserva)

```bash
cd packages/frontend
npx wrangler login
NEXT_PUBLIC_API_URL=https://sil.<subdominio>.workers.dev NEXT_PUBLIC_APP_URL=https://sil.<subdominio>.workers.dev API_ORIGIN=https://api.sil.odilon.luciano.sh \
  yarn opennextjs-cloudflare build && yarn opennextjs-cloudflare deploy
```

O build do OpenNext não funciona no Windows com `node_modules` em junção (o Turbopack não acha o `next`): use Linux/WSL com
instalação própria, ou o GitHub Actions.

## IP real do usuário no backend (segredo compartilhado)

O `worker.js` (entrada do Worker, `main` do `wrangler.jsonc`) apaga todo `x-sil-*` vindo do navegador e, em `/api/v1/*` e `/uploads/*`,
manda `x-sil-proxy-secret` (segredo) e `x-sil-client-ip` (`cf-connecting-ip`). O backend (`config/forwarded-client-ip.ts`) só adota esse
IP quando o segredo bate; sem segredo válido (webhooks Mercado Pago/Telegram, API key, MCP) segue o IP que o ALB vê. Vazio = desligado.
Passo único (o mesmo valor, 32+ caracteres aleatórios, nos dois lados; nunca no git):

```bash
# 1. Worker (segredo de runtime, não de build)
cd packages/frontend && npx wrangler secret put SIL_PROXY_SECRET        # cola o valor quando pedir
# 2. Backend: chave FRONTEND_PROXY_SECRET no segredo sil/prod/app do Secrets Manager, e na lista `secrets` da task ECS
#    (ecs.tf); depois force um novo deploy da tarefa.
```

Teste: um `curl` direto no ALB com `x-sil-client-ip` forjado e sem segredo não muda o IP; pelo Worker, o IP do log é o seu.

## Rollback

Automático: se o Worker novo sobe mas a fumaça (`scripts/smoke-frontend.sh`) reprova, o job `frontend` roda `wrangler rollback` para a
versão anterior e termina vermelho. Build quebrado nem chega a publicar, então a produção segue na versão atual. O passo usa
`--yes` e ainda não foi exercitado: no primeiro deploy real (ou forçando uma falha da fumaça em teste), confira que ele voltou a versão.

Manual:

`cd packages/frontend && npx wrangler rollback` (ou painel: Workers & Pages → `sil` → Deployments → versão anterior).

## Limites conhecidos

- O WAF do ALB ainda vê só os IPs da Cloudflare (o teto `waf_rate_limit` é folgado de propósito). O backend, não: com o segredo
  abaixo ligado, `req.ip` (limite por IP, login/dispositivo novo, auditoria) é o IP real do usuário. Com domínio próprio na
  Cloudflare, o app e a API passam a ser do mesmo site e o proxy deixa de ser necessário.
- Sem domínio próprio, e-mails e links usam a URL `workers.dev`.
- `proxy.ts` usa `geoip-country` só com `TRUST_PROXY_HEADERS=true`; no Worker essa variável não existe, então o idioma
  cai no `Accept-Language` (comportamento já previsto no código).
