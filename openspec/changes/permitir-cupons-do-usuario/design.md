## Decisões

1. **Mesmo model `Coupon` com `ownerUserId` opcional** (nulo = catálogo do admin). Alternativa: model `UserCoupon`;
   descartada, duplicaria validação, validade, share e métricas.
2. **Privacidade é o ponto crítico.** Hoje `listActive`, `share` e `findActiveCoupon` buscam sem dono. Todos passam a
   filtrar `ownerUserId IS NULL OR ownerUserId = <sessão>`; as rotas de admin filtram `ownerUserId IS NULL` (admin não
   lê nem edita cupom privado por elas).
3. **Rotas do usuário:** `POST/PATCH/DELETE /coupons/mine[/:id]`, reaproveitando os DTOs e validações do admin
   (`targetUrl` https aceita pelo provider da loja; `AWIN_OUTRAS` aceita qualquer host, como hoje).
4. **Código restrito** a `^[A-Za-z0-9_-]{1,40}$` para cupom de usuário: o código entra no texto publicado e não pode
   virar link.
5. **Oferta com cupom:** `ComposeSalesPostDto.couponId` opcional, gravado em `SalesPost.couponId` para a aprovação e o
   agendamento revalidarem (hoje só olham o cupom do link). Modelo de texto sem `{cupom}` → o servidor acrescenta a
   linha "Cupom: CÓDIGO (válido até dd/mm)". O link continua sendo o do produto.
6. **Awin:** reaproveita a credencial `MarketplaceTag` (`apiToken`, `publisherId`, `advertiserId`); token no header
   `Authorization`, nunca na query nem em log; `membership=joined`, `type=voucher`, `advertiserIds` das lojas que a
   pessoa configurou; voucher sem código é ignorado; importa como cupom privado com `externalId` para não duplicar
   (coluna adicionada só nesse grupo). Acionado por botão, sem job agendado.

## Riscos

- Vazamento de cupom privado por um `findFirst` esquecido: teste de dois usuários em cada caminho.
- Cupom digitado errado ou já esgotado: a tela e o aviso dizem que o SIL não confere o código na loja.
- Migration só `migrate deploy`; `createdByAdminId` nullable não apaga dado.
