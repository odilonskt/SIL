## 1. Migrations (agente: backend)

- [x] 1.1 Testes antes: spec do schema/migration que falha sem `Coupon`, `ReferralCode`, `ReferralSignup`, `ReferralConversion`. Verificar com `yarn --cwd packages/backend test coupons referrals`.
- [x] 1.2 `schema.prisma`: enums `CouponKind` (PERCENT, FIXED, FREE_SHIPPING) e `CouponStatus` (ACTIVE, PAUSED); model `Coupon` (índices `status`, `expiresAt`, `marketplace`); `AffiliateLink.couponId String?` com índice. Verificar com `yarn --cwd packages/backend prisma validate`.
- [x] 1.3 `schema.prisma`: `ReferralCode` (`userId` e `code` únicos), `ReferralSignup` (`referredUserId` único), `ReferralConversion` (`paymentId` e `referredUserId` únicos). Verificar com `yarn --cwd packages/backend prisma validate`.
- [x] 1.4 Gerar migration nova (nunca editar existentes) e `prisma:generate`. Verificar com `yarn --cwd packages/backend prisma migrate deploy` (sem reset) e `yarn --cwd packages/backend type-check`.

## 2. Backend: cupons (agente: backend)

- [x] 2.1 Testes: CRUD admin (403 para USER, validade invertida, `value` x `kind`, `targetUrl` http/fora da allow-list = 400). Verificar com `yarn --cwd packages/backend test coupons`.
- [x] 2.2 Implementar `modules/coupons/` admin (`RolesGuard` + `@Roles('ADMIN')`) e a validação de `targetUrl` reaproveitando a validação do provider via registry. Verificar com `yarn --cwd packages/backend test coupons`.
- [x] 2.3 Testes: `GET /coupons` só ativos e dentro da validade, `limit` 0 e 51 = 400, 401 sem token (mutar o filtro de validade e ver o teste falhar). Verificar com `yarn --cwd packages/backend test coupons`.
- [x] 2.4 Implementar `GET /coupons` (filtro `marketplace`, `limit` 1 a 50). Verificar com `yarn --cwd packages/backend test coupons`.
- [x] 2.5 Testes: `POST /coupons/:id/share` (tag do usuário, `couponId`, cupom expirado = 404, usuário A não gera em nome de B, `couponId` no corpo de `POST /affiliate-links` não vale). Verificar com `yarn --cwd packages/backend test coupons affiliate-links`.
- [x] 2.6 Implementar `share` chamando `AffiliateLinksService.create` com `couponId` interno (parâmetro do serviço, não do DTO HTTP). Verificar com `yarn --cwd packages/backend test coupons affiliate-links`.
- [x] 2.7 Testes e extração do montador de fatos de `campaigns.service.ts` (~180) para função única, mais variáveis `couponCode`, `couponDiscount`, `couponExpires`, cupom expirado no envio não renderiza, aviso "link de afiliado", preset "cupom" em `content-template-presets.ts`. Verificar com `yarn --cwd packages/backend test campaigns content`.
- [x] 2.8 Testes e implementação de cliques por cupom em `analytics.service.ts` (padrão `getUserTopProducts`, `where userId`, A não vê B). Verificar com `yarn --cwd packages/backend test analytics`.

## 3. Backend: indicação (agente: backend)

- [x] 3.1 `env.schema.ts`: `REFERRAL_DISCOUNT_PERCENT` (padrão 10, mín. 1, máx. 50) com teste em `env.schema.spec.ts`. Verificar com `yarn --cwd packages/backend test env.schema`.
- [x] 3.2 Testes e `modules/referrals/`: geração de código de 8 caracteres aleatório, único, retry em colisão. Verificar com `yarn --cwd packages/backend test referrals`.
- [x] 3.3 Testes e `RegisterDto.ref` (regex e tamanho) + `ReferralSignup` em `AuthService.register`; auto-indicação bloqueada; ref inexistente/inativo não bloqueia nem revela. Verificar com `yarn --cwd packages/backend test auth referrals`.
- [x] 3.4 Testes e `GET /referrals/validate` (`@Public()`, throttle ~10/min, `{ valid }` idêntico para inexistente e inativo, 400 para entrada malformada) e `GET /referrals/me` (só do próprio, 401 sem token). Verificar com `yarn --cwd packages/backend test referrals`.
- [x] 3.5 Testes e `referralDiscountFor(userId, plan)` aplicada em `PaymentsService.createCheckout` (só servidor, só primeira compra, `external_reference` intacto, campos do cliente ignorados). Verificar com `yarn --cwd packages/backend test payments`.
- [x] 3.6 Testes e conversão em `activateSubscriptionFromPayment` (`upsert` por `paymentId`, só `approved`, webhook repetido/paralelo, segundo pagamento não duplica, estorno não reverte). Verificar com `yarn --cwd packages/backend test payments` e mutação removendo o unique para ver falhar.
- [x] 3.7 Fechamento do backend. Verificar com `yarn --cwd packages/backend lint:check`, `yarn --cwd packages/backend type-check` e `yarn --cwd packages/backend build`.

## 4. Frontend: cupons e admin (agente: frontend)

- [x] 4.1 Testes e `app/dashboard/coupons` (filtro por marketplace, cartão com copiar, validade, "Gerar meu link", "Criar post com este cupom", estados carregando/vazio/erro/403, aviso "link de afiliado" e limite honesto). Verificar com `yarn -s test` em `packages/frontend`.
- [x] 4.2 Testes e `app/admin/coupons` + card em `app/admin/page.tsx` (403 para não ADMIN). Verificar com `yarn -s test` em `packages/frontend`.
- [x] 4.3 Cartão de cliques por cupom no dashboard. Verificar com `yarn -s test` em `packages/frontend`.
- [x] 4.4 Namespace `Coupons` nos 7 idiomas (`packages/frontend/messages`), com paridade de chaves. Verificar com `yarn -s test` (inclui `minimal-ui-source`) e `yarn -s type-check` em `packages/frontend`.

## 5. Frontend: indicação (agente: frontend)

- [x] 5.1 Testes e leitura de `?ref=` em `components/auth/register-form.tsx` com cookie SameSite Lax (~30 dias) enviado em `ref`. Verificar com `yarn -s test` em `packages/frontend`.
- [x] 5.2 Testes e cartão de indicação em `components/settings/billing-page.tsx` (código, link, copiar, contagens, aviso de que não há comissão paga pela plataforma). Verificar com `yarn -s test` e `yarn -s type-check` em `packages/frontend`.

## 6. Docs (agente: backend)

- [x] 6.1 Criar `docs/AFFILIATE_COUPONS.md` (modelo, endpoints, regras, limites honestos do v1). Verificar com `grep -c "comissão" docs/AFFILIATE_COUPONS.md`.
- [x] 6.2 Linha em `docs/README.md` e `REFERRAL_DISCOUNT_PERCENT` em `docs/ENVIRONMENT_VARIABLES.md` (e `docs/PUBLIC_API.md` se a rota pública `validate` couber ali). Verificar com `grep -n "AFFILIATE_COUPONS\|REFERRAL_DISCOUNT_PERCENT" docs/README.md docs/ENVIRONMENT_VARIABLES.md`.

## 7. QA (agente: qa)

- [x] 7.1 Aceite ponta a ponta: admin cria cupom, afiliado lista, gera link, cria post com `{{couponCode}}`, clica e vê o clique; cadastro com `?ref=`, checkout com desconto no sandbox do Mercado Pago, webhook gera uma conversão, `GET /referrals/me` mostra os números. Verificar com o relatório do qa; falhas viram issues `[qa]`.

## 8. Devops (agente: devops)

- [x] 8.1 `.env.example` (raiz e backend) e compose com `REFERRAL_DISCOUNT_PERCENT`; conferir que CI não precisa de segredo novo. Verificar com `grep -rn REFERRAL_DISCOUNT_PERCENT .env.example packages/backend/.env.example docker-compose*.yml`.

## 9. Security (agente: security, obrigatório)

- [x] 9.1 Revisar pagamento (valor só no servidor, webhook repetido/paralelo, desconto duplicado), enumeração em `validate`, IDOR em `me`/`share`/métricas, allow-list de `targetUrl`, cupom expirado. Verificar com o relatório do security; achados viram issues com label `security`.

## 10. Reviewer (agente: reviewer)

- [x] 10.1 Revisão final contra os cenários dos dois specs e as regras do repo (guards globais, `where userId`, env no Zod, `PlanAccessService`). Verificar com o veredito do reviewer. Nota: reviewer: CHANGES na 1ª rodada, achados médios e baixos tratados (Suspense, testes de update/remove e de ref, auditoria de admin, plural, mensagem de campanha); não houve segunda rodada do reviewer. O build do Next passou após os ajustes de frontend (Suspense, plural).
- [x] 10.2 Pré-requisitos humanos registrados no PR: texto legal (termos/privacidade) cobrindo indicação e cupons, `MERCADOPAGO_*` no ambiente de teste, tags de afiliado do admin. Evidência: PR #285, seção "Antes de ir para produção (ação humana)".

## 11. Ajustes do reviewer: expiração, auditoria e limites (agente: backend)

- [x] 11.1 Testes e preferência do Mercado Pago com `expires: true`, `expiration_date_from` (agora menos 60 s) e `expiration_date_to` (agora mais 60 min), ISO 8601 com offset `+00:00`, sem env nova. Verificar com `yarn --cwd packages/backend test payments`. Evidência: `modules/payments/payments.service.ts` e `payments.referral.spec.ts`.
- [x] 11.2 Testes e aviso de auditoria `REFERRAL_DISCOUNT_REUSED` no webhook (pago menor que o preço do plano sem indicação ou com conversão de outro `paymentId`, inclusive o perdedor da corrida do unique; sem conversão, plano ativado; mesmo pagamento repetido não avisa). Verificar com `yarn --cwd packages/backend test payments referrals`. Evidência: `modules/payments/payments.service.ts`, `payments.referral.spec.ts` e `referrals/referrals.service.spec.ts`.
- [x] 11.3 Testes e auditoria das ações de admin `COUPON_CREATED`, `COUPON_UPDATED`, `COUPON_DELETED`. Verificar com `yarn --cwd packages/backend test coupons`. Evidência: `modules/coupons/coupons.service.ts` e `coupons.service.spec.ts`.
- [x] 11.4 Testes e mensagem de campanha quando nenhuma oferta tem cupom válido. Verificar com `yarn --cwd packages/backend test campaigns`. Evidência: `modules/campaigns/campaigns.service.ts` e `campaigns.service.spec.ts`.
- [x] 11.5 Documentar em `docs/AFFILIATE_COUPONS.md` os limites aceitos do v1 (janela de 60 min, pendente aprovado após expirar, auto-indicação por conta descartável, throttle global sem trust proxy, rascunho aprovado após a expiração do cupom, `share` sem productId). Verificar com `grep -n "60 min" docs/AFFILIATE_COUPONS.md`. Evidência: `docs/AFFILIATE_COUPONS.md`.

## Workflow follow-up

Depois de implementado: qa (grupo 7), devops (grupo 8), security (grupo 9) e reviewer (grupo 10), nessa ordem, roteados pela sessão principal. Arquivar o change (`openspec archive`) só depois da revisão e do merge, por quem tem essa decisão. Follow-ups declarados fora do v1: estorno reverter conversão, OAuth capturar `ref`, comparação de IP/dispositivo, ingestão de cupons por API oficial (issue #182).
