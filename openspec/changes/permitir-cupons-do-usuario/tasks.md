Ordem por valor entregue. Testes antes do código.

## 1. Cadastro manual e privado (backend)

- [ ] 1.1 Testes de dois usuários para listagem, `share`, rotas de admin e composer. Verificar com `yarn --cwd packages/backend test coupons composer` (falhando antes)
- [ ] 1.2 Migration aditiva (`ownerUserId`, `createdByAdminId` opcional) e filtro de dono. Verificar com `yarn --cwd packages/backend prisma migrate deploy` e `yarn --cwd packages/backend test coupons`
- [ ] 1.3 `POST/PATCH/DELETE /coupons/mine`, DTO com código restrito, teto e auditoria. Verificar com `yarn --cwd packages/backend test coupons`

## 2. Tela "Meu cupom" (frontend)

- [ ] 2.1 Formulário em diálogo reaproveitando `coupon-form-dialog.tsx`, selo "Meu cupom", estados e aviso, 7 idiomas. Verificar com `yarn --cwd packages/frontend test coupons messages`
- [ ] 2.2 `/coupons` redireciona para `/dashboard/coupons`. Verificar com `yarn --cwd packages/frontend test loading-routes sitemap`

## 3. Oferta com cupom (backend + frontend)

- [ ] 3.1 `couponId` no composer e em `SalesPost`, linha do cupom, revalidação em aprovar e agendar. Verificar com `yarn --cwd packages/backend test composer sales-posts` e `yarn --cwd packages/backend prisma migrate deploy`
- [ ] 3.2 Seletor de cupom em `/compose` e botão "Divulgar com um produto" no cartão. Verificar com `yarn --cwd packages/frontend test compose coupons messages`
- [ ] 3.3 Atualizar `COUPONS.md` (BR-COUP-002 e regras novas) e `AFFILIATE_COUPONS.md`. Verificar com `grep -n "ownerUserId\|cupom próprio" docs/business-rules/COUPONS.md`

## 4. Importar da Awin (depois da decisão 4)

- [ ] 4.1 **[HUMANO]** Testar o endpoint com uma conta Awin real: limite de chamadas, formato e termos. Verificar com o resultado anotado no `design.md`
- [ ] 4.2 Cliente, importação idempotente e botão, com testes sem rede. Verificar com `yarn --cwd packages/backend test coupons awin` e `yarn --cwd packages/frontend test coupons`
