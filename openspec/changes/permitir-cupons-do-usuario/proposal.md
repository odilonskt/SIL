## Why

O afiliado quer divulgar o cupom que ele tem em mãos e montar oferta de produto com cupom. Hoje só o ADMIN cadastra
cupom, então o usuário depende de outra pessoa.

## O que já existe (verificado em `develop`)

- `coupons` é **cupom de loja** (marketplace), não desconto do plano do SIL (`docs/business-rules/COUPONS.md`). O único
  desconto do SIL é o de indicação (`referrals`); "Resgatar código" (`/redeem`) ainda não existe.
- Admin: CRUD em `/admin/coupons`. Usuário: `GET /coupons`, `POST /coupons/:id/share`, tela `/dashboard/coupons`,
  cliques por cupom.
- Campanha e composer usam `{cupom}` e `{validade}`. O composer só aplica o cupom que já está no link
  (`AffiliateLink.couponId`, único por usuário e cupom), então **um cupom não serve para vários produtos**.
- "Criar post com este cupom" leva a `/automations?preset=cupom` (modelo de campanha), sem levar o cupom escolhido.
- Monitor de ofertas não lê cupom.
- `/coupons` mostra "Ainda não disponível", embora a tela real seja `/dashboard/coupons`.

## APIs de cupom nas lojas

| Loja | Situação | Fonte |
|---|---|---|
| Awin (as lojas Awin do SIL) | **Confirmada**: `POST https://api.awin.com/publisher/{publisherId}/promotions` lista promoções e vouchers com validade e link rastreado; o código só vem para quem entrou no programa do anunciante | https://help.awin.com/apidocs/promotions.md |
| Mercado Livre | Não encontrada para afiliado. A documentação de "cupons do vendedor" é para quem vende | https://developers.mercadolivre.com.br/pt-br/cupons-do-vendedor |
| Shopee, AliExpress | Não confirmada (só fontes de terceiros; documentação oficial atrás de login) | — |
| Amazon, Rakuten, demais | Não verificada | — |

Por isso a primeira entrega é **cadastro manual**; importar pela Awin vem depois.

## What Changes

- Usuário cadastra, edita, pausa e apaga **os próprios** cupons, visíveis só para ele.
- Composer aceita escolher um cupom para o produto ("oferta com cupom"), sem depender do link.
- "Criar post com este cupom" abre o composer com o cupom escolhido.
- Depois: importar vouchers da Awin com a credencial do usuário.
- Fora de escopo: cupom visível para outros usuários (exigiria moderação); ler cupom de página ou grupo (scraping);
  calcular preço com desconto; validar se a loja aceita o código; cupom de desconto no plano do SIL.
- Sem promessa de venda ou comissão; a tela diz que o cupom foi informado pelo usuário e deve ser conferido na loja.

## Capabilities

### New Capabilities
- `user-coupons`: cupons do próprio usuário, oferta com cupom e importação oficial.

### Modified Capabilities
<!-- `marketplace-coupons` está na change `affiliate-coupons`, não arquivada; os requisitos dela continuam valendo para
     os cupons do catálogo. BR-COUP-002 (só ADMIN cura) passa a valer apenas para o catálogo. -->

## Impact

- Prisma (aditivo): `Coupon.ownerUserId` opcional, `createdByAdminId` passa a opcional, `SalesPost.couponId` opcional.
- Backend: `coupons/`, `composer/`, `automation/sales-posts.service.ts`, `campaigns/`.
- Frontend: `dashboard/coupons`, `compose`, `/coupons` (redireciona); `Coupons` e `Compose` nos 7 idiomas.
- Docs: `docs/business-rules/COUPONS.md`, `docs/AFFILIATE_COUPONS.md`.

## Decisões do dono

1. Usuário pode cadastrar cupom próprio? Isso muda BR-COUP-002. (proposta: sim, privado.)
2. Quais planos cadastram, e quantos cupons ativos? (proposta: todos; 100.)
3. Validade é obrigatória quando a loja não informa? (proposta: sim, para nunca divulgar vencido.)
4. A importação pela Awin entra? Precisa confirmar limite de chamadas e termos de uso na conta real.
5. Algum dia cupom compartilhado entre usuários? (proposta: não agora.)
