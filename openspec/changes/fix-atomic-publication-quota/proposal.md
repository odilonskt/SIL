## Why

Resolve a issue #63. A cota mensal de publicações (`Plan.maxPublicationsPerMonth`) e a de links de afiliado
(`Plan.maxAffiliateLinksPerMonth`) são checadas por contagem e só depois o registro é criado, fora de uma transação
com trava. Requisições paralelas passam do limite. A contagem também cobra o que nunca foi publicado. Verificado em
`origin/develop` (2026-11-09), `packages/backend/src/modules/`:

- `shared/plan-access/plan-access.service.ts` (`assertCanPublish`): `salesPost.count` com `status: { not: 'DRAFT' }`.
  `CANCELED` entra na conta. Pela máquina de estados (`automation/sales-post-transitions.ts`), `CANCELED` só vem
  de `DRAFT`: um rascunho rejeitado nunca saiu, mas passa a consumir cota.
- `automation/sales-posts.service.ts`: `create` chama `assertCanPublish(userId)` fora de transação, e `approve`
  (DRAFT → SCHEDULED) também. A criação/transição vem depois, sem trava.
- `campaigns/campaigns.service.ts`: `assertRunnable` chama `assertCanPublish(userId)` e o `runOnce` cria o
  `SalesPost` depois, sem trava. Uma execução agendada concorre com o composer e com o post manual.
- `composer/composer.service.ts` já faz certo: `pg_advisory_xact_lock` por usuário e `assertCanPublish(userId, tx)`
  dentro da mesma transação da criação (#208). O PR #448 (#68) extrai essa trava para `lockUserPublishing` em
  `automation/publish-guard.service.ts` e a usa no `create` manual, mas ainda conta a cota **antes** da trava.
- `affiliate-links/affiliate-links.service.ts` (`create`): `assertCanGenerateAffiliateLink` conta, chama o provedor
  do marketplace (rede) e só então cria. A mesma corrida da issue, apontada nela como "fora de escopo, checar na spec".

Severidade baixa (excesso limitado a requisições simultâneas do mesmo usuário), mas é cobrança: o plano vende um teto
que hoje não segura, e o rascunho rejeitado cobra de quem não publicou.

## What Changes

- **Uma trava por usuário para tudo que consome cota de publicação.** `create` e `approve` de
  `SalesPostsService`, a execução de campanha (manual e agendada) e o composer rodam "trava → contagem → criação ou
  transição" numa única transação. A trava é a `lockUserPublishing` do #448; se o #448 não tiver entrado, esta change
  traz o helper.
- **O que conta na cota:** tudo menos `DRAFT` e `CANCELED`, por exclusão, para que um status novo conte por padrão (o
  `ASSISTED` da #176, combinado com essa change). `FAILED` conta porque a publicação foi tentada (decisão a confirmar,
  ver Open Questions na tasks).
- **Cota de links de afiliado** com o mesmo padrão, sem segurar a trava durante a chamada de rede: pré-checagem
  rápida antes do provedor (como hoje) e recontagem sob trava própria do usuário, na mesma transação do `create`.
- Os limites continuam só no `PlanAccessService`: `assertCanPublish(userId, tx)` e um
  `assertCanGenerateAffiliateLink(userId, tx)` que aceita o cliente da transação, como `assertCanPublish` já aceita.

Fora de escopo: fuso do "mês corrente" (`startOfCurrentMonth` usa a hora local, issue #279), teto diário para planos
sem limite (decisão aberta na #68) e mudança de schema.

## Capabilities

### New Capabilities
- `publication-quota`: a cota mensal de publicações e a de links de afiliado contam só o que foi publicado ou está
  para publicar, e não estouram sob requisições paralelas do mesmo usuário.

### Modified Capabilities
<!-- `sales-post-lifecycle` não muda: as transições de status continuam as mesmas -->

## Impact

- Backend apenas: `shared/plan-access/plan-access.service.ts` (+ spec), `automation/sales-posts.service.ts` (+ spec),
  `campaigns/campaigns.service.ts` (+ spec), `affiliate-links/affiliate-links.service.ts` (+ spec) e, se o #448 não
  tiver entrado, `automation/publish-guard.service.ts`.
- Sem migration, sem variável de ambiente nova, sem dependência nova.
- Comportamento visível: rascunho rejeitado devolve a cota; a N-ésima requisição paralela acima do limite recebe o
  mesmo `403` de hoje ("Limite de X publicações por mês do seu plano atingido"), em vez de passar.
- Concorrência com a change da #125 (`fix/campanha-selecao-elegivel`, mexe em `runOnce`/`selectBestOffer`): esta só
  envolve o trecho `assertCanPublish` + `salesPost.create` do `runOnce`; quem implementar por último faz rebase.
