## Why

A home mostra os mesmos três exemplos falsos duas vezes: a lista do hero (`DEMO_OFFERS`, "Loja de exemplo" com selo "Exemplo", `hero-section.tsx`) e o carrossel `Showcase` (`OfferShowcaseCard`, com "Milhares por mês" e "-20%" inventados). Visitantes não veem oferta real nem um caminho claro para começar a gerar o próprio link. Além disso, `api.mercadolibre.com` responde 401/403 sem token, então `MercadoLivreProvider.validateProductUrl` e `fetchDescription` (e com eles `POST marketplace/preview`) já não funcionam sem Bearer.

## What Changes

- Novo endpoint público `GET marketplace/featured-offers` que junta duas fontes: itens curados do Mercado Livre (API oficial, token de app) e produtos `APPROVED` do banco. Resposta enxuta, sem dados de usuário, tag de afiliado, links nem contagens. Cache Redis; falha de uma fonte não derruba a outra.
- Agregador construído sobre a interface `FeaturedOfferSource`: um novo marketplace entra depois com uma nova classe, sem alterar a home.
- Serviço de token de app do Mercado Livre (cache Redis, nunca logado nem devolvido) e correção do `MercadoLivreProvider` para enviar `Authorization: Bearer` (conserta também `POST marketplace/preview`).
- Reuso das variáveis existentes `MERCADO_LIVRE_APP_ID` / `MERCADO_LIVRE_SECRET_KEY`, agora declaradas em `env.schema.ts`; nova `FEATURED_OFFER_ITEM_IDS` opcional.
- Frontend: nova `offers-section.tsx` substitui `ShowcaseSection` em `app/page.tsx` (mesma contagem de seções); busca no servidor com `revalidate: 900`; seção some quando as duas fontes vêm vazias; sem selo "Exemplo" e sem números inventados; cada card leva a `/register?from=offers`; hero perde a lista `DEMO_OFFERS`; textos nos 7 idiomas; `images.remotePatterns` restrito à allowlist.
- Fora de escopo: outros marketplaces (Amazon/Magalu via Awin sem consulta de produto; Shopee/eBay exigem credenciais), exibir link de afiliado ou dado de usuário no endpoint público, alterar `OfferShowcaseCard` e a página de produtos, `demo-offers.ts` (segue usado por `publish-demo.tsx`), alterar os tetos de `minimal-ui-source.test.ts`.

## Capabilities

### New Capabilities
- `home-featured-offers`: endpoint público de ofertas em destaque e a seção da home que o consome.

### Modified Capabilities
- `marketplace-provider-registry`: o provider do Mercado Livre passa a autenticar com token de app nas consultas de item; fontes de oferta destacada plugáveis por interface.

## Impact

- Backend: `packages/backend/src/modules/marketplace/` (provider do ML, serviço de token, fontes, agregador, controller, módulo), `modules/products/products.service.ts` (método enxuto novo), `src/config/env.schema.ts` e `env.schema.spec.ts`.
- Frontend: `lib/api.ts`, `next.config.ts`, `app/page.tsx`, `components/home/{offers-section,marketplace-logos,integrations-section,hero-section,showcase-section}`, `messages/{ar,en,es,ja,ko,pt,zh}.json`, testes.
- Env/docs: `.env.example`, `packages/backend/.env.example`, `docs/ENVIRONMENT_VARIABLES.md`, compose/CI. Sem migration de banco.
- Ponto em aberto: o fluxo `client_credentials` do ML não consta na documentação oficial consultada (ver `design.md`).
