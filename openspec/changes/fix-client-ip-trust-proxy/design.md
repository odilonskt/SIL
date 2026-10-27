# Design

## Context

Express só olha `X-Forwarded-For` quando `trust proxy` está ligado; desligado (padrão), `req.ip` é o endereço do socket.
Atrás do nginx do `docker-compose.prod.yml`, o socket é sempre o container do nginx. O `nginx.conf` define
`X-Forwarded-For $proxy_add_x_forwarded_for`, que **acrescenta** o IP de quem conectou ao nginx ao que o cliente já
mandou. Com `trust proxy = 1`, o Express descarta o último salto (o nginx) e lê a entrada anterior, o IP que o nginx
viu; qualquer coisa que o cliente tenha escrito antes fica à esquerda e é ignorada.

## Decisions

- **Número de saltos, não `true` nem lista de CIDRs.** `trust proxy = true` confia em qualquer `X-Forwarded-For` e
  permite forjar o IP. Uma lista de CIDRs (ex.: a sub-rede da bridge do Docker) é mais precisa, mas amarra o código a
  um endereçamento que muda entre ambientes. `hops` descreve a topologia ("há 1 proxy na frente") e é o que o pedido
  original fixou. Rejeitado: `loopback`/`uniquelocal` (confiaria em qualquer cliente de rede privada).
- **Padrão 0.** Dev e qualquer exposição direta continuam como hoje. Um valor errado para mais cria um vetor de
  spoofing; um valor errado para menos só mantém o bug atual. O padrão fica no lado seguro.
- **Helper `applyTrustProxy(app, hops)` em `src/config/trust-proxy.ts`.** `main.ts` chama `NestFactory.create` e
  `app.listen`, então não é testável por unidade. O helper recebe a aplicação (`NestExpressApplication`) e permite um
  teste `supertest` que monta o mesmo `ThrottlerGuard` + controller e confirma `req.ip`. O teste existente
  `api-keys/public-api.http.spec.ts` já faz `nestApp.set('trust proxy', true)` direto; ele pode continuar assim (é um
  teste de limite por chave) ou migrar para o helper, a critério do executor.
- **Env no Zod, coerção para número.** `z.coerce.number().int().min(0).max(10).default(0)`. Vazio e ausente viram 0.
  `abc`, `-1`, `1.5`, `11` falham na validação de inicialização (regra do repo: toda env passa por
  `env.schema.ts`).

## Ordem de implantação e dependência de rede (registrar, não executar aqui)

`trust proxy` só é seguro se o cliente não puder alcançar o backend sem passar pelo nginx. Hoje
`docker-compose.prod.yml` publica `${APP_PORT:-3001}:3001`. Ordem:

1. `fix-prod-compose-runtime` (cria o `redis` e mexe em `backend.environment` do compose de produção).
2. Esta change pode entrar aqui: só acrescenta a linha `TRUST_PROXY_HOPS` (padrão `0`), sem mudar comportamento.
3. `harden-compose-network-exposure`, grupos 1 a 3 (dev, Postgres, Redis, senhas), e depois `harden-containers-and-nginx`
   (TLS no nginx; hoje o `ssl_certificate` está comentado).
4. `harden-compose-network-exposure`, **grupo 4**: só o nginx publica porta (`80` e `443`), backend e frontend sem
   `ports`. É a precondição desta change. Ordem recomendada por aquela própria change:
   `fix-prod-compose-runtime` → grupos 1-3 → `harden-containers-and-nginx` → grupo 4.
5. **Só depois do passo 4**, definir `TRUST_PROXY_HOPS=1` no ambiente de produção.

O código desta change pode ser mergeado e implantado antes, com o padrão `0`, sem mudar comportamento. A ordem foi
conferida nas propostas das duas changes de rede; reconferir se elas mudarem.

## Risks / Trade-offs

- [Backend publicado com `hops=1`: o cliente forja `X-Forwarded-For` e fura todo rate limit por IP] → mitigado pela
  ordem acima e pela precondição documentada em `docs/DEPLOY.md`; não há como o backend descobrir sozinho que está
  exposto.
- [CDN ou balanceador na frente do nginx exige `hops=2`] → documentado; o operador acerta o valor. Valor a menos
  devolve o IP do balanceador (volta ao balde compartilhado).
- [IPs antigos em `AuditLog`, cliques e views continuam sendo o IP do nginx] → aceito; não há como reconstruir. A
  heurística de novo dispositivo vai tratar o primeiro login pós-correção de cada usuário como "novo" uma vez (o IP
  real nunca foi visto) **somente se o user-agent também for novo** (`isNewDeviceOrIp` considera "conhecido" quem
  bateu em IP *ou* user-agent); é inofensivo (um aviso por e-mail) e esperado.
- [Dev com Docker Compose de desenvolvimento] → não tem nginx; fica em `0`, nada muda.
