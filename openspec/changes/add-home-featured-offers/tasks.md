# Tasks

Regra: testes antes do código que cobrem (`*.spec.ts` ao lado do código, `PrismaService`/Redis/`fetch` simulados, nenhuma rede real). Node roda no Windows via PowerShell (ver `CLAUDE.md`); no backend use `lint:check`, nunca `yarn lint`. Ordem: grupos 1, 2 e 3 (backend) antes do 4 (frontend); devops (5) pode andar em paralelo ao 3.

## 1. Token do Mercado Livre e env (agente `backend`)

- [ ] 1.1 Confirmar o fluxo de token de aplicação na documentação oficial do ML (a página "Authentication and Authorization" consultada em 2026-11-03 só documenta `authorization_code` e `refresh_token`, `expires_in` 10800, e não cita `client_credentials`; ver `design.md`). Registrar a conclusão (endpoint, grant, `expires_in`) no PR. Se não houver fluxo oficial de token de app, parar e acionar o usuário, sem contorno. Verificar com o link da página e do trecho citado no PR
- [ ] 1.2 Testes vermelhos em `config/env.schema.spec.ts`: `MERCADO_LIVRE_APP_ID`/`MERCADO_LIVRE_SECRET_KEY` opcionais; `FEATURED_OFFER_ITEM_IDS` ausente vira lista vazia, ids válidos passam, id inválido lança erro citando a variável. Verificar com `yarn --cwd packages/backend test env.schema` (falha)
- [ ] 1.3 Declarar as três variáveis em `config/env.schema.ts`. Verificar com `yarn --cwd packages/backend test env.schema && yarn --cwd packages/backend type-check`
- [ ] 1.4 Testes vermelhos de `MercadoLivreTokenService`: cache hit sem chamada de emissão; expirado emite uma vez sob concorrência (single-flight); TTL `expires_in - 300`; falha não loga token nem segredo; sem credenciais devolve `null`. Verificar com `yarn --cwd packages/backend test mercado-livre-token` (falha)
- [ ] 1.5 Implementar `MercadoLivreTokenService` (Redis `marketplace:ml:app-token`) conforme confirmado em 1.1. Verificar com `yarn --cwd packages/backend test mercado-livre-token && yarn --cwd packages/backend type-check`

## 2. Provider do Mercado Livre com Bearer (agente `backend`)

- [ ] 2.1 Testes vermelhos em `providers/mercado-livre.provider.spec.ts`: Bearer em `validateProductUrl` e `fetchDescription`; sem credenciais sem cabeçalho; 403 com token vira erro sem corpo. Verificar com `yarn --cwd packages/backend test mercado-livre.provider` (falha)
- [ ] 2.2 Enviar o Bearer nos dois métodos de `mercado-livre.provider.ts`. Verificar com `yarn --cwd packages/backend test mercado-livre marketplace`

## 3. Endpoint de ofertas em destaque (agente `backend`)

- [ ] 3.1 Testes vermelhos do agregador (`featured-offers.service.spec.ts`): mescla com curados primeiro, dedupe, limite 9, uma fonte falhando, ambas vazias, cache 15 min e 60 s para vazio, fonte nova plugada. Verificar com `yarn --cwd packages/backend test featured-offers` (falha)
- [ ] 3.2 Testes vermelhos do controller: `@Public()`, formato da resposta, ausência de `userId`/tag/`_count`/links, `imageUrl` fora da allowlist vira `null`, throttle padrão presente (não pula os dois throttlers). Verificar com `yarn --cwd packages/backend test featured-offers.controller` (falha)
- [ ] 3.3 Criar em `ProductsService` o método enxuto `findFeaturedForHome(limit)` (`select` mínimo, só `APPROVED`, `createdAt desc`) com teste. Verificar com `yarn --cwd packages/backend test products.service`
- [ ] 3.4 Implementar a interface `FeaturedOfferSource`, `MercadoLivreCuratedSource`, `CatalogProductsSource`, o agregador, o controller `GET marketplace/featured-offers` e o registro no `marketplace.module.ts`. Verificar com `yarn --cwd packages/backend test featured-offers marketplace && yarn --cwd packages/backend type-check && yarn --cwd packages/backend lint:check`
- [ ] 3.5 Documentar as variáveis em `.env.example`, `packages/backend/.env.example` e `docs/ENVIRONMENT_VARIABLES.md`. Verificar com `grep -n FEATURED_OFFER_ITEM_IDS .env.example packages/backend/.env.example docs/ENVIRONMENT_VARIABLES.md` (três arquivos)
- [ ] 3.6 Teste manual: `curl /api/v1/marketplace/featured-offers` com credenciais (itens + banco), sem credenciais (só banco) e sem nada (`offers: []`); segunda chamada sem requisição de saída ao ML. Verificar com os três `curl` e `redis-cli ttl marketplace:featured-offers:v1`
- [ ] 3.7 Revisão de segurança do grupo. Verificar com a skill `security-review` (sem achado aberto)

## 4. Home com seção única de ofertas (agente `frontend`)

- [ ] 4.1 Ler `node_modules/next/dist/docs/` (revalidate e `next/image`) conforme `AGENTS.md`. Verificar citando o doc consultado no PR
- [ ] 4.2 Testes vermelhos: novo `offers-section.test.tsx` (renderiza mocks, alt do logo, moeda, desconto só com `originalPrice`, imagem nula, lista vazia não renderiza, `href` `/register?from=offers`); ajustar `hero-section.test.tsx` (sem lista de exemplo). Verificar com `yarn --cwd packages/frontend test offers-section hero-section` (falha)
- [ ] 4.3 `getFeaturedOffers()` em `lib/api.ts` (`fetch` com `next: { revalidate: 900 }`, `[]` em erro) e `images.remotePatterns` na allowlist em `next.config.ts`. Verificar com `yarn --cwd packages/frontend type-check` e `grep -n "\*\*\|unoptimized" packages/frontend/next.config.ts` (sem resultado)
- [ ] 4.4 Extrair o mapa de logos para `components/home/marketplace-logos.ts` e reusar em `integrations-section.tsx`. Verificar com `yarn --cwd packages/frontend test integrations-section`
- [ ] 4.5 Criar `components/home/offers-section.tsx` (logo grande, foto, título em 2 linhas, preço, "Gerar meu link", CTA final, linha de fonte oficial, `ScrollCarousel` existente, `motion-safe:`, primeiro card com `border-primary`) e trocar `ShowcaseSection` em `app/page.tsx`. Verificar com `yarn --cwd packages/frontend test offers-section minimal-ui-source`
- [ ] 4.6 Remover `DEMO_OFFERS` do hero e as chaves sem uso (`offersLabel`, `offerAria`, `offerStore`, `exampleBadge`, `offers.*`); atualizar a cópia nos 7 locales mantendo as chaves que a página de produtos usa; manter `demo-offers.ts` e `OfferShowcaseCard`. Verificar com `yarn --cwd packages/frontend test && yarn --cwd packages/frontend type-check && yarn --cwd packages/frontend lint`
- [ ] 4.7 Verificação no navegador: `/` mostra uma seção com logos e fotos reais, sem "Exemplo", sem erro no console, sem rolagem horizontal em 375 px, tema escuro legível, CTA vai a `/register?from=offers`; com o backend parado a seção some. Verificar com a navegação manual descrita

## 5. Env em compose e CI (agente `devops`)

- [ ] 5.1 Adicionar `MERCADO_LIVRE_APP_ID`, `MERCADO_LIVRE_SECRET_KEY` e `FEATURED_OFFER_ITEM_IDS` (valores vazios, sem segredo real) a `docker-compose.yml`, `docker-compose.prod.yml` e aos exemplos de CI, se o backend os lê de lá. Verificar com `docker compose config` sem erro e `grep -n FEATURED_OFFER_ITEM_IDS docker-compose*.yml`
- [ ] 5.2 Opcional: nota em `packages/backend/.env.example` / `docs/DEVELOPMENT.md` de que o backend no host usa `redis://127.0.0.1:<REDIS_HOST_PORT>`. Verificar com `grep -n REDIS_HOST_PORT docs/DEVELOPMENT.md`

## Workflow follow-up

- [ ] qa: home a 1280 e 375 px e no tema escuro, axe na seção (contraste dos logos em `bg-card` no escuro), teclado no carrossel, backend fora do ar com seção oculta e página intacta
- [ ] devops: analisar compose/CI e variáveis novas
- [ ] arquivar a change (`openspec archive add-home-featured-offers`) só após revisão e merge
