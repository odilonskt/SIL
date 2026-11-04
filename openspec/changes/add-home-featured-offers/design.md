## Contexto

Duas fontes (itens curados do ML e produtos APPROVED do banco) atrás de um endpoint; o front busca no servidor e a home sai do cache do Next, então a carga no backend não cresce com o tráfego.

## Decisões

- **Interface `FeaturedOfferSource`** (`name`, `fetch(limit)`), implementações `MercadoLivreCuratedSource` e `CatalogProductsSource`, registradas no módulo e somadas por um agregador. Alternativa descartada: um serviço único com `if` por marketplace (cada marketplace novo mexeria no código existente).
- **Agregação**: curados primeiro (ordem de `FEATURED_OFFER_ITEM_IDS`), depois banco por `createdAt` desc; dedupe por marketplace + id do item, ou título normalizado; máximo 9; `Promise.allSettled`.
- **Cache Redis** `marketplace:featured-offers:v1`: 15 min; resultado vazio ou com fonte falha: 60 s, para não martelar o ML.
- **Token de app do ML**: `MercadoLivreTokenService`, chave `marketplace:ml:app-token`, TTL = `expires_in` - 300 s, uma busca por vez (single-flight), nunca logado nem devolvido. Sem credenciais, a fonte curada fica desligada.
- **Imagens**: o backend só devolve `imageUrl` https de host da allowlist (`mlstatic.com` e hosts dos marketplaces suportados), senão `null`; o front usa a mesma lista em `images.remotePatterns` (sem `**`, sem `unoptimized`).
- **Reuso de env**: `MERCADO_LIVRE_APP_ID` / `MERCADO_LIVRE_SECRET_KEY` (decisão do usuário, sem segundo par de credenciais).

## Risco aberto: fluxo de token do Mercado Livre

Verificação feita em 2026-11-03 na página oficial "Authentication and Authorization" (`developers.mercadolibre.com.ar/en_us/authentication-and-authorization`; a versão `.com.br` também abre quando se envia User-Agent de navegador): ela documenta `POST https://api.mercadolibre.com/oauth/token` com `grant_type=authorization_code` e `refresh_token`, e `expires_in` de 10800 s (3 h). **Não documenta `client_credentials`.** A suposição anterior (grant `client_credentials`, ~6 h) não está confirmada. Por isso os cenários dizem "obtém um token de aplicação pelo fluxo documentado" e a tarefa 1.1 do backend é confirmar o fluxo antes de codar. Se a doc oficial só permitir `authorization_code` (token de usuário dono do app), registrar a limitação, parar e acionar o usuário, em vez de criar contorno. O TTL do cache sempre sai do `expires_in` devolvido, nunca de valor fixo.

## Ordem de migração

Backend primeiro (endpoint devolve `offers: []` sem fontes), depois frontend (seção some com lista vazia), depois devops. Sem migration de banco.
