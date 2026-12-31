# Cupons de afiliado e indicação

Contrato: `openspec/changes/affiliate-coupons/`. Código: `packages/backend/src/modules/coupons/` e
`modules/referrals/`.

## Cupons

### Modelo

`Coupon`: `marketplace`, `code`, `title`, `kind` (`PERCENT`, `FIXED`, `FREE_SHIPPING`), `value`, `minOrderValue`,
`terms`, `targetUrl`, `startsAt`, `expiresAt`, `status` (`ACTIVE`, `PAUSED`), `createdByAdminId`.
`AffiliateLink.couponId` (opcional) liga um link gerado ao cupom; os cliques vêm de `AffiliateLinkClick`.
O cupom é curado pelo ADMIN ou importado de um provedor (abaixo).

### Importação por API oficial

`CouponAggregatorService.sync(<provedor>)` grava no banco; nenhuma tela chama a API externa. **Ainda não há rota nem
agendamento que dispare a sincronização** (próxima entrega), então nada é importado sozinho.

| Provedor | Situação |
| --- | --- |
| Awin | Adapter pronto (`POST /publisher/{id}/promotions`, 20 chamadas/min). Não testado com conta real |
| Afilio, Rakuten | API documentada, sem adapter |
| Shopee, Amazon, Mercado Livre | Sem API oficial de cupom confirmada para afiliado |

- Só entram ofertas de programas em que a conta entrou, com título, endereço `https` e validade.
- **Nada é inventado:** sem tipo nem valor de desconto (`kind = OTHER`), e promoção sem código fica sem código.
- Código **exclusivo** ou que **atribui a venda** à conta que importou é descartado: repassado, a comissão do cliente
  iria para a plataforma. O link rastreado dessa conta não é guardado.
- O cliente só vê o importado com `CouponProvider.enabled` e `publishToClients` ligados (padrão desligado).
  **Antes de ligar, ter o consentimento do provedor:** os termos da Awin restringem repassar o conteúdo.
- Sem duplicar: único por provedor + ID externo. O que some do provedor numa sincronização completa deixa de ser
  vendável (`removedAt`). Pausa manual (`status`) sobrevive.
- O envelope da resposta da Awin não é documentado: formato desconhecido falha a sincronização sem remover nada.

### Endpoints

| Rota | Quem | Descrição |
| --- | --- | --- |
| `GET/POST /admin/coupons`, `PATCH/DELETE /admin/coupons/:id` | ADMIN (`RolesGuard`) | CRUD; USER recebe 403 |
| `GET /coupons?marketplace=&limit=` | autenticado | Só cupons válidos; `limit` inteiro de 1 a 50 (padrão 20), campo extra = 400 |
| `POST /coupons/:id/share` | autenticado | Gera (ou devolve o já existente) o link de afiliado do próprio usuário para o cupom |
| `GET /analytics/coupons` | autenticado | Cliques por cupom dos links do próprio usuário |

Nenhuma dessas rotas é pública nem usa chave de API; por isso não estão em `PUBLIC_API.md`.

### Regras

- **Validade:** um cupom só é listado, compartilhado ou renderizado se `status = ACTIVE` e
  `startsAt <= agora < expiresAt`; importado também precisa continuar no provedor liberado (filtro único em
  `coupon-validity.ts`). Expirado, pausado, ainda não iniciado ou não liberado em `share` = 404.
- **Validação no servidor (admin):** `expiresAt > startsAt`; `PERCENT` com `value` de 1 a 100; `FIXED` com
  `value > 0`; `FREE_SHIPPING` sem `value`; `targetUrl` https.
- **Allow-list via provider:** não há lista central de hosts. Cada provider de marketplace expõe
  `acceptsTargetUrl(url)` (reaproveita o `hostPattern` dele) e o service consulta o registry. Marketplace sem
  provider ou sem esse método (ex.: Awin genérica) rejeita com 400.
- **Share:** reaproveita `AffiliateLinksService.create` (tag de afiliado do usuário, `PlanAccessService`, provider
  oficial). `couponId` é parâmetro interno; o corpo de `POST /affiliate-links` não o aceita (400). É idempotente
  por (`userId`, `couponId`), com unique no banco: chamadas repetidas devolvem o mesmo link, nunca o de outro
  usuário; em corrida, o P2002 do unique leva a uma nova busca.
- **Templates:** variáveis `{{couponCode}}`, `{{couponDiscount}}`, `{{couponExpires}}` e o preset "cupom". Se o
  template usa essas variáveis e o cupom do link está expirado, pausado ou removido no envio, a oferta é pulada
  no ciclo da campanha (log sem dados pessoais, nenhum `SalesPost`). Posts com cupom levam o aviso
  "link de afiliado".

### Limites honestos do v1

- O uso real de um cupom no marketplace não é observável (só API oficial, sem scraping). "Usos" = cliques nos
  links ligados ao cupom.
- A plataforma não calcula nem paga comissão.
- Rascunho (SEMI_AUTOMATIC) aprovado depois da expiração do cupom ainda carrega o texto gravado na criação;
  não há revalidação na aprovação.
- Um link criado por `share` não tem `productId`, então não é vinculado a campanhas por produto.

## Indicação

### Endpoints

| Rota | Descrição |
| --- | --- |
| `GET /referrals/me` | Código, link e contagens do próprio usuário (401 sem token) |
| `GET /referrals/validate?code=` | **Pública** (`@Public()`), throttle 10/min por IP. Responde `{ valid }`, idêntico para código inexistente e inativo; entrada malformada = 400; não revela o dono |
| `POST /auth/register` com `ref` | Opcional; `ref` inexistente ou inativo não bloqueia nem revela; auto-indicação é bloqueada |

`GET /referrals/validate` é a única rota pública nova; fica documentada aqui porque `PUBLIC_API.md` lista só as
rotas por chave de API.

### Regras

- **Código:** 8 caracteres aleatórios (`crypto.randomInt`), sem 0/O/1/I/L, em **letras maiúsculas** (o regex só
  aceita maiúsculas), único por usuário e global, com nova tentativa em colisão.
- **Desconto só no servidor e só na primeira compra:** `referralDiscountFor(userId, plan)` em
  `PaymentsService.createCheckout`. Retorna 0 sem `ReferralSignup`, se já existe conversão ou pagamento
  `CONFIRMED` anterior. Aplica `REFERRAL_DISCOUNT_PERCENT` (padrão 10, de 1 a 50) em centavos inteiros;
  `external_reference` não muda e nada do cliente influencia o valor.
- **Conversão idempotente:** `activateSubscriptionFromPayment` faz `upsert` por `paymentId` (só pagamento
  aprovado), com unique também em `referredUserId`. Webhook repetido ou paralelo e segundo pagamento não
  duplicam.
- **Sessão com validade:** todo checkout (com ou sem desconto) tem prazo (1 hora), gravado em `Payment.expiresAt` e devolvido ao cliente, para o link com desconto não ser reaproveitado.
- **Desconto reutilizado:** se o valor pago é menor que o preço do plano e o usuário não tem `ReferralSignup`
  ou já tem conversão de outro pagamento, o plano é ativado (o cliente pagou), nenhuma conversão é criada e
  (inclusive o perdedor de uma corrida, quando o P2002 do unique é de outro `paymentId`; o mesmo `paymentId` repetido
  não avisa) grava-se `AuditLog` `REFERRAL_DISCOUNT_REUSED` (entidade `Payment`, id do pagamento, userId).

### Limites honestos do v1

- Desconto duplo residual: dois checkouts simultâneos do mesmo indicado, pagos dentro da janela de ~60 min,
  recebem ambos o desconto; só uma conversão é registrada e o segundo caso fica auditado.
- Auto-indicação por conta descartável é aceita no v1: a plataforma só rastreia e não paga comissão; o dano é um
  desconto único de `REFERRAL_DISCOUNT_PERCENT`.
- Sem `trust proxy` (issue #25; ver `TRUST_PROXY_HOPS` em `docs/DEPLOY.md`), o throttle de `/referrals/validate` vira um balde global por IP do proxy; o
  cadastro não depende dele.
- `Coupon.createdByAdminId` usa RESTRICT; revisar para SetNull quando existir fluxo de exclusão de conta.
- Sem reversão da conversão em estorno.
- `ref` não é capturado em cadastro por OAuth (login social cria o usuário sem `ReferralSignup`; coberto por teste).
- Sem comparação de IP ou dispositivo.
- Sem comissão calculada ou paga pela plataforma.

## Pendências humanas

Termos e privacidade ainda não cobrem indicação nem cupons, e o checkout precisa de `MERCADOPAGO_*` no ambiente
de teste antes de produção.
