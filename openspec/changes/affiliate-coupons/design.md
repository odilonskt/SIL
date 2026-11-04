## Contexto e divergências do plano (verificadas no código)

- O montador de fatos do template está **inline** em `campaigns.service.ts` (~linhas 180-197, `renderTemplate(...)` de
  `content/utils/render-template.ts`); não há util compartilhado. Decisão: extrair para função única usada por
  campanhas e pelos novos campos de cupom, sem mudar as variáveis existentes. `renderTemplate` já escapa HTML.
- O enum `Marketplace` tem 12+ valores; não existe allow-list pública de hosts. Cada provider tem um `hostPattern`
  privado (ex.: `aliexpress.provider.ts`, providers awin). Decisão: validar `targetUrl` reaproveitando a validação do
  provider do marketplace (método de aceite de URL exposto pelo registry), em vez de duplicar regex. Allow-list a
  confirmar com os providers.
- `AffiliateLinksService.create(userId, dto)` hoje não aceita `couponId` e `CreateAffiliateLinkDto` é público; o
  `couponId` entra por parâmetro interno (não pelo DTO HTTP) para o cliente não atribuir cliques a cupom alheio.
- `Payment` não tem `planId`; por isso `ReferralConversion` guarda `planId`, `amountCents`, `discountCents`.
  `PaymentStatus` tem PENDING, CONFIRMED, FAILED, REFUNDED.
- `webhookEvent` é gravado **depois** de `activateSubscriptionFromPayment` (janela de corrida). A conversão usa
  `upsert` com unique em `paymentId`, sem depender dessa checagem.
- Throttlers nomeados existentes: `default` e `api-key` (`app.module.ts`). `validate` usa `@Throttle({ default })`
  estrito; rotas públicas que não throttlam precisam pular os dois nomes, o que não é o caso aqui.
- Existe a issue #182 (ingestão de cupons por API oficial): fora deste change; o `Coupon` é curado pelo admin.
- Pasta de mensagens do frontend: `packages/frontend/messages/*.json` (ar, en, es, ja, ko, pt, zh).

## Decisões

1. **Dois módulos** (`coupons`, `referrals`), espelhando `products`/`support`. Alternativa descartada: um módulo único
   "affiliate-perks" (acopla regras de pagamento a CRUD de cupom).
2. **Atribuição por `AffiliateLink.couponId`** (FK opcional). Alternativa: tabela de cliques própria por cupom;
   descartada, `AffiliateLinkClick` já existe e agrupar por `couponId` segue o padrão de `getUserTopProducts`.
3. **Cupom de marketplace é informativo**: sem validação de uso no marketplace. Checar o cupom por scraping é
   proibido pelas regras do projeto (só API oficial).
4. **Código de indicação aleatório de 8 caracteres** (alfabeto sem caracteres ambíguos, `crypto.randomInt`), unique por
   usuário e global; colisão tenta de novo. Não sequencial, para dificultar enumeração.
5. **Desconto só no servidor** via `referralDiscountFor(userId, plan)`: retorna 0 se não há `ReferralSignup`, se já
   existe `ReferralConversion` do usuário ou pagamento `CONFIRMED` anterior (primeira compra). Aplica
   `REFERRAL_DISCOUNT_PERCENT` ao preço em centavos inteiros, depois divide por 100 para o `unit_price`. Checkout e
   webhook chamam a mesma função; o webhook grava `discountCents` a partir do valor realmente pago, nunca do cliente.
   Alternativa: cupom nativo do Mercado Pago; descartada (acopla ao provider e exige recorrência).
6. **Conversão idempotente**: `upsert` por `paymentId`, unique também em `referredUserId` (um desconto por indicado).
7. **`validate` anti-enumeração**: resposta `{ valid: boolean }` idêntica (status e corpo) para inexistente e
   inativo; throttle ~10/min por IP; nenhum dado do dono.
8. **Limites do v1 declarados**: sem reversão em estorno, sem OAuth, sem comparação de IP/dispositivo, sem
   comissão. Auto-indicação bloqueada no cadastro.
9. **Preferência com prazo**: `expires: true`, `expiration_date_from` = agora menos 60 s (tolerância de relógio),
   `expiration_date_to` = agora mais 60 min, ISO 8601 `+00:00`; sem env nova. Reduz a janela de checkouts pendentes.
10. **Aviso em vez de bloqueio**: pago menor que o preço sem direito ao desconto (sem indicação ou conversão de outro
    `paymentId`, incluindo o perdedor da corrida) grava `REFERRAL_DISCOUNT_REUSED`, não cria conversão e não bloqueia
    a ativação, porque o cliente já pagou. O mesmo `paymentId` repetido não reavisa.

## Riscos

- Pagamento: desconto errado vira prejuízo; cobrir por testes de mutação nos filtros e no unique.
- Corrida no webhook: mitigada pelo unique, não eliminada na checagem de `webhookEvent` (fora de escopo).
- Dados pessoais/legal: termos e privacidade não cobrem indicação nem cupom; ação humana antes de produção.
- Migration: só `migrate deploy`; nunca reset.
- Limites aceitos do v1: dois checkouts pendentes pagos dentro da janela de 60 min; pendente (boleto/Pix) aprovado
  após a expiração; auto-indicação por conta descartável (a plataforma só rastreia, não paga comissão); throttle de
  `/referrals/validate` vira balde global sem trust proxy (issue #25); bug anterior do `WebhookEvent` (issue #284) fora
  do escopo.
- `Coupon.createdByAdminId` usa RESTRICT; revisar para SetNull quando existir exclusão de conta de admin.
- `share` não recebe `productId`: o cupom não vincula campanha por produto.
- Rascunho SEMI_AUTOMATIC aprovado depois da expiração do cupom pode sair com cupom vencido (limite do v1).
