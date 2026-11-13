# Credenciais de afiliação por marketplace

O que é **da plataforma** (variável de ambiente, igual para todos os usuários) e o que é **do usuário** (guardado em `MarketplaceTag`, criptografado em repouso). Código: `packages/backend/src/modules/marketplace/`.

## Do usuário (`MarketplaceTag.affiliateTag`)

Sempre um JSON criptografado, validado no servidor por `marketplace-credential-schema.ts`.

| Marketplaces | Campos | Verificação |
| --- | --- | --- |
| Mercado Livre, Amazon, AliExpress, Shopee, eBay, Etsy, JD.com, Rakuten | `tag` (ID de afiliado, `A-Za-z0-9._-`, até 100) | só o formato; a tag apenas é acrescentada à URL |
| Lojas via Awin (Magalu, Americanas, Natura, Netshoes, Awin outras etc.) | `apiToken` (secreto), `publisherId`, `advertiserId` | remota: `GET /accounts` da Awin com o token |
| TikTok Shop, Lazada | nenhum: "em breve" (sem API oficial utilizável) | não aceita configuração |

- `GET /marketplace-tags/providers` devolve esse catálogo (campos, obrigatórios, disponibilidade).
- `POST /marketplace-tags/:marketplace/test` atualiza `status` (`PENDING`/`CONNECTED`/`INVALID`). Sem API para checar, fica `PENDING` com `verified: false`.
- Nenhuma rota devolve o valor salvo. Valores antigos (string crua) continuam lidos e viram `{ "tag": ... }` no próximo `PUT`.

## Da plataforma (variáveis de ambiente)

| Marketplace | Variáveis |
| --- | --- |
| AliExpress | `ALIEXPRESS_APP_KEY`, `ALIEXPRESS_APP_SECRET` |
| Shopee | `SHOPEE_AFFILIATE_APP_ID`, `SHOPEE_AFFILIATE_SECRET` |
| eBay | `EBAY_CLIENT_ID`, `EBAY_CLIENT_SECRET` |
| Etsy | `ETSY_API_KEY` |
| Rakuten | `RAKUTEN_AFFILIATE_ID`, `RAKUTEN_APPLICATION_ID` |

Lista levantada por `grep` nos providers; conferir contra `config/env.schema.ts` antes de depender dela. Ver [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

## Pendências conhecidas

- Verificação remota de AliExpress e Shopee (depende das credenciais da plataforma, então uma falha pode não ser do usuário).
- Auditoria de criar, trocar e remover (#77) e limite de testes por usuário (hoje por IP).
