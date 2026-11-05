# Tasks

Regra: em cada grupo de correção, primeiro o teste que reproduz a falha (e **falha** pelo motivo certo), depois a
correção, depois a revisão com a skill `security-review`. Node roda no Windows (ver `CLAUDE.md`).

## 1. Testes que reproduzem a falha (agente `backend`)

- [x] 1.1 Criar `packages/backend/src/config/trust-proxy.spec.ts` com app Nest mínimo (um controller que devolve `req.ip` e um que usa `@Ip()`), `ThrottlerGuard` com armazenamento em memória e `supertest`. Casos: `hops=1` com `X-Forwarded-For: 203.0.113.7` devolve `203.0.113.7`; `hops=1` com `198.51.100.9, 203.0.113.7` devolve `203.0.113.7`; `hops=2` com `203.0.113.7, 10.0.0.2` devolve `203.0.113.7`; `hops=0` com cabeçalho forjado devolve o loopback. Verificar com `yarn --cwd packages/backend test trust-proxy` (os casos de `hops` maior que 0 falham porque `applyTrustProxy` ainda não existe/não tem efeito)
- [x] 1.2 No mesmo arquivo, caso de rate limit: rota com `@Throttle({ default: { limit: 5, ttl: 60000 } })`; com `hops=1`, 6 chamadas do cliente A dão 429 na sexta e 1 chamada do cliente B não dá 429; com `hops=0`, 6 chamadas com `X-Forwarded-For` distintos dão 429 na sexta. Verificar com `yarn --cwd packages/backend test trust-proxy` (o caso do cliente B falha hoje: o balde é único)
- [x] 1.3 Teste de ambiente em `packages/backend/src/config/env.schema.spec.ts` (criar se não existir): `validateEnv` sem `TRUST_PROXY_HOPS` devolve `0`; com `"1"` devolve o número `1`; com `abc`, `-1`, `1.5`, `11` lança erro que cita `TRUST_PROXY_HOPS`. Verificar com `yarn --cwd packages/backend test env.schema` (falha: a variável ainda não está no schema)
- [x] 1.4 Teste de integração do login: com `hops=1`, `POST /auth/login` com `X-Forwarded-For: 203.0.113.7` chama `AuthService.login` com `meta.ip = "203.0.113.7"` (serviço simulado); reutilizar o padrão de `auth.controller.spec.ts` se já existir. Verificar com `yarn --cwd packages/backend test auth.controller`

## 2. Correção no backend (agente `backend`)

- [x] 2.1 Em `config/env.schema.ts`, adicionar `TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(10).default(0)`. Verificar com `yarn --cwd packages/backend test env.schema`
- [x] 2.2 Criar `config/trust-proxy.ts` exportando `applyTrustProxy(app: NestExpressApplication, hops: number)` (um `app.set('trust proxy', hops)`) e chamá-lo em `main.ts` logo após `NestFactory.create`, lendo `configService.get('TRUST_PROXY_HOPS')`. Verificar com `yarn --cwd packages/backend test trust-proxy && yarn --cwd packages/backend type-check` (todos os testes do grupo 1 passam)
- [x] 2.3 Rodar a suíte inteira do backend e o lint sem reescrever arquivos. Verificar com `yarn --cwd packages/backend test && yarn --cwd packages/backend lint:check`
- [x] 2.4 Revisão de segurança do diff (spoofing de `X-Forwarded-For`, padrão seguro, nenhum valor de segredo em log). Verificar com a skill `security-review` sobre o diff da branch (sem achado aberto). Nota: agente `security` PASS, sem achado crítico, alto ou médio; baixo aberto e aceito: a precondição da porta 3001 não é imposta no startup (só documentada e avisada no compose); amarrar a 3001 a `127.0.0.1` vai na mesma PR do `TRUST_PROXY_HOPS=1` (`harden-compose-network-exposure`). Sugestão opcional: trocar `trust proxy: true` por `applyTrustProxy(app, 1)` em `public-api.http.spec.ts`.

## 3. Compose e documentação (agente `devops`)

- [x] 3.1 Em `docker-compose.prod.yml`, serviço `backend`, `environment`: `TRUST_PROXY_HOPS: ${TRUST_PROXY_HOPS:-0}`. Se `fix-prod-compose-runtime` já alterou o bloco, só acrescentar a linha. Verificar com `docker compose -f docker-compose.prod.yml config | grep TRUST_PROXY_HOPS` (mostra `"0"` sem a variável definida)
- [ ] 3.2 Documentar `TRUST_PROXY_HOPS` em `packages/backend/.env.example`, `packages/backend/.env.docker.example` (ambos com `0` e comentário sobre `1` atrás do nginx), `docs/ENVIRONMENT_VARIABLES.md` e `docs/DEPLOY.md` (precondição: 3001 inacessível ao público; ordem em relação às changes de exposição de rede; `2` com CDN na frente). Verificar com `grep -n TRUST_PROXY_HOPS packages/backend/.env.example packages/backend/.env.docker.example docs/ENVIRONMENT_VARIABLES.md docs/DEPLOY.md` (quatro arquivos listados)
- [ ] 3.3 Registrar na PR a ordem de implantação de `design.md` (`fix-prod-compose-runtime` → `harden-compose-network-exposure` grupos 1-3 → `harden-containers-and-nginx` → grupo 4 → `TRUST_PROXY_HOPS=1`) e reconferir se as propostas dessas changes mudaram. Verificar com `grep -n "ports" docker-compose.prod.yml` mostrando que só o `nginx` publica porta antes de ligar `TRUST_PROXY_HOPS=1`

## 4. Validação ponta a ponta (agente `devops`, só depois do grupo 4 de `harden-compose-network-exposure` aplicado, isto é, com a porta 3001 fechada ao público)

- [ ] 4.1 Subir `postgres`, `redis`, `backend` e `nginx` (`--profile nginx-optional`) com `TRUST_PROXY_HOPS=1` e fazer `curl -k -X POST https://localhost/api/v1/auth/login` com credenciais de teste. Verificar com `docker compose -f docker-compose.prod.yml exec postgres psql -U postgres -d feedback_db -c 'select ip from "AuditLog" order by "createdAt" desc limit 1'` mostrando o IP do cliente (não o do container do nginx)
- [ ] 4.2 Com o mesmo ambiente, mandar `curl -k -H 'X-Forwarded-For: 1.2.3.4' ...` e conferir que o IP gravado **não** é `1.2.3.4`. Verificar com a mesma consulta do 4.1
- [ ] 4.3 Esgotar o limite de login por um IP (6 POSTs) e confirmar que outro IP de cliente ainda consegue tentar. Verificar com a saída dos `curl` (429 no sexto do primeiro; resposta diferente de 429 no outro)

## Workflow follow-up

`qa` repete 4.1 a 4.3 de forma independente e confirma que, com `TRUST_PROXY_HOPS=0`, o comportamento é o de hoje. Análise do `devops`: confirmar a ordem com as changes de exposição de rede (grupo 4 de `harden-compose-network-exposure`) antes de ligar `TRUST_PROXY_HOPS=1` em produção. Arquivar a change só após a revisão (`openspec archive`).
