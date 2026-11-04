## Why

Hoje o afiliado só ganha pelo link de afiliado do marketplace e não tem o que divulgar além do produto. Dois ganchos
faltam: (1) cupons de marketplace curados pelo admin, para divulgar junto do link; (2) um código de indicação da
plataforma, que dá desconto na assinatura e mostra quem o afiliado trouxe. Quem sente: afiliados (conteúdo mais
convincente, métrica de indicação) e o admin (hoje sem canal para publicar cupons).

Limite honesto, repetido na UI e na documentação: o uso real de um cupom de marketplace acontece no site do
marketplace e não é observável por nós. "Usos" de cupom = cliques nos links do afiliado ligados ao cupom. A
plataforma não calcula nem paga comissão; o ganho real vem da rede de afiliados do marketplace. Só a indicação tem
conversão real (pagamento `approved` no Mercado Pago, que é nosso).

## What Changes

- Novo módulo backend `coupons`: model `Coupon`, CRUD admin em `/admin/coupons`, `GET /coupons` e
  `POST /coupons/:id/share` para o afiliado. `AffiliateLink` ganha `couponId` opcional.
- Variáveis de template `{{couponCode}}`, `{{couponDiscount}}`, `{{couponExpires}}` e preset "cupom"; cupom expirado ou
  pausado não renderiza no envio.
- Métrica de cliques por cupom do próprio afiliado (analytics, sempre `where userId`).
- Novo módulo backend `referrals`: `ReferralCode`, `ReferralSignup`, `ReferralConversion`; `RegisterDto.ref` opcional;
  `GET /referrals/validate` (público, throttle estrito) e `GET /referrals/me`.
- Desconto de indicação só no servidor, só na primeira compra, via `referralDiscountFor` compartilhada por
  `createCheckout` e pelo webhook; `external_reference` (`userId:planId`) inalterado. Env `REFERRAL_DISCOUNT_PERCENT`
  (padrão 10, mín. 1, máx. 50).
- Frontend: `dashboard/coupons`, `admin/coupons` (+ card em `admin/page.tsx`), cartão de cliques por cupom, `?ref=` no
  cadastro (cookie SameSite Lax, ~30 dias), cartão de indicação em `settings/billing-page.tsx`; namespace `Coupons`
  nos 7 idiomas; aviso "link de afiliado" em tudo que é divulgado.
- Docs: `docs/AFFILIATE_COUPONS.md`, linha em `docs/README.md`, `docs/ENVIRONMENT_VARIABLES.md`.
- Fora de escopo: cálculo ou pagamento de comissão; ingestão automática de cupons por rede (issue #182); reversão da
  conversão em estorno (o webhook ignora reembolso hoje); login social (OAuth) não captura `ref`; comparação de
  IP/dispositivo; texto legal de termos e privacidade (ação humana antes de produção); vitrine de ofertas
  (`home-deals-and-post-composer`, outro escopo e branch).

## Capabilities

### New Capabilities
- `marketplace-coupons`: cupons de marketplace curados pelo admin, listagem e compartilhamento pelo afiliado,
  variáveis de template e métricas de cliques.
- `referral-codes`: código de indicação da plataforma, desconto de primeira compra e conversão rastreada.

### Modified Capabilities
Nenhuma. Os specs existentes (`sales-post-lifecycle`, `marketplace-provider-registry`) não mudam de requisito.

## Impact

- Prisma: migration nova (`Coupon`, `ReferralCode`, `ReferralSignup`, `ReferralConversion`, enums, `AffiliateLink.couponId`).
  Sem alterar migrations existentes; validar com `prisma migrate deploy`.
- Backend: `packages/backend/src/modules/coupons/` e `referrals/` (novos), `payments/payments.service.ts`,
  `auth/auth.service.ts` e `auth/dto/register.dto.ts`, `affiliate-links/` (`couponId`), `campaigns/campaigns.service.ts`,
  `content/content-template-presets.ts`, `analytics/analytics.service.ts`, `config/env.schema.ts`.
- Frontend: `packages/frontend/src/app/dashboard/coupons`, `app/admin/coupons`, `app/admin/page.tsx`,
  `components/auth/register-form.tsx`, `components/settings/billing-page.tsx`, `messages/*.json` (7 idiomas).
- Env: `REFERRAL_DISCOUNT_PERCENT` (opcional, padrão 10).
- Riscos: pagamento e anti-fraude (security obrigatório); corrida de idempotência já existente no webhook
  (`webhookEvent` é gravado depois do processamento); allow-list de hosts por marketplace a confirmar com os providers;
  estorno não reverte conversão no v1; texto legal não cobre indicação/cupom (ação humana).
