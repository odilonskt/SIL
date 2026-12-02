# Credenciais de afiliação por marketplace

As chaves de loja são **do usuário** (BR-MKT-002), coladas no painel (guardadas em `MarketplaceTag`, criptografado em repouso). Código: `packages/backend/src/modules/marketplace/`.

## Do usuário (`MarketplaceTag.affiliateTag`)

Sempre um JSON criptografado, validado no servidor por `marketplace-credential-schema.ts`.

| Marketplaces | Campos | Verificação |
| --- | --- | --- |
| Mercado Livre, Amazon | `tag` (ID de afiliado, `A-Za-z0-9._-`, até 100) | só o formato; a tag apenas é acrescentada à URL |
| Shopee | `appId`, `secret` (secreto) | só o formato; nenhuma API é chamada ao salvar |
| AliExpress | `appKey`, `appSecret` (secreto), `trackingId` (opcional) | só o formato |
| eBay | `clientId`, `clientSecret` (secreto) | só o formato |
| Rakuten | `affiliateId`, `applicationId` (secreto) | só o formato |
| Etsy | `apiKey` (secreto) | só o formato |
| JD.com | `appKey`, `appSecret` (secreto), `accessToken` (secreto), `unionId` | só o formato |
| Lojas via Awin (Magalu, Americanas, Natura, Netshoes, Awin outras etc.) | `apiToken` (secreto), `publisherId`, `advertiserId` | remota: `GET /accounts` da Awin com o token |
| TikTok Shop | `appKey`, `appSecret` (secreto) do app do próprio usuário; o token OAuth fica em `SocialConnection.credential` | só o formato |
| Lazada | nenhum: "em breve" (sem API oficial utilizável) | não aceita configuração |

- `GET /marketplace-tags/providers` devolve esse catálogo (campos, obrigatórios, disponibilidade).
- `POST /marketplace-tags/:marketplace/test` atualiza `status` (`PENDING`/`CONNECTED`/`INVALID`). Sem API para checar, fica `PENDING` com `verified: false`.
- Nenhuma rota devolve o valor salvo. Valores antigos (string crua) continuam lidos e viram `{ "tag": ... }` no próximo `PUT`.

## Da plataforma (variáveis de ambiente)

Nenhuma chave de loja. As variáveis `SHOPEE_*`, `ALIEXPRESS_*`, `EBAY_*`, `RAKUTEN_*`, `ETSY_*`, `JD_UNION_*` e `TIKTOK_SHOP_APP_*` foram removidas. Ver [ENVIRONMENT_VARIABLES.md](ENVIRONMENT_VARIABLES.md).

## Armazenamento e criptografia

| Dado | Onde | Cifrado em repouso | Devolvido pela API |
| --- | --- | --- | --- |
| Chaves de loja (todas as acima) | `MarketplaceTag.affiliateTag` | Sim (`CredentialCryptoService`, JSON inteiro) | Nunca (só `status`, datas) |

## Pendências conhecidas

- Verificação remota de AliExpress, Shopee, eBay e Rakuten ao salvar (hoje só o formato é validado).
- Auditoria de criar, trocar e remover (#77) e limite de testes por usuário (hoje por IP).
