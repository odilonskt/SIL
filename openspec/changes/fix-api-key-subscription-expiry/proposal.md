# Proposal

## Why

A chave de API continua válida depois que a assinatura vence: `ApiKeyGuard` reimplementa a regra de plano em vez de
usar o `PlanAccessService` e nunca olha `expiresAt`. Acesso pago de graça. Reportado duas vezes: issue #75
(`[security]`) e issue #91 (`[qa]`, com um spec que já prova a falha).

Verificado em `packages/backend/src/modules/api-keys/guards/api-key.guard.ts`:

- O `select` do Prisma (linhas 44-59) busca `subscription.status` e `subscription.plan.{apiEnabled,
  maxApiRequestsPerMonth}`, mas não `subscription.expiresAt`.
- A checagem (linha 75) é `!subscription || subscription.status !== 'ACTIVE' || !subscription.plan.apiEnabled` —
  sem olhar vencimento.
- Nada no backend grava `EXPIRED` quando a assinatura vence (sem `@Cron`, sem job): uma assinatura paga com
  `expiresAt` no passado mantém `status = 'ACTIVE'` indefinidamente, então a omissão nunca se corrige sozinha.
- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` já centraliza a regra certa: a função
  interna `isSubscriptionValid` (linhas 10-15) exige `status === 'ACTIVE'` **e** (`expiresAt` nulo ou no futuro), e é
  usada por `assertCanGenerateAffiliateLink`, `assertCanPublish`, `assertCanCreateTemplate`,
  `assertCanCreateChannelSignature` e `hasAutomationAccess`. Só o `ApiKeyGuard` ficou de fora, contra a regra do
  `CLAUDE.md` raiz ("Plan and subscription limits go through `PlanAccessService`, not ad hoc `Subscription`/`Plan`
  queries").
- Existe um spec que já prova a falha, escrito antes desta change:
  `packages/backend/src/modules/api-keys/guards/api-key.guard.subscription-expiry.qa.spec.ts`, com `it.failing`.

**Cenário (issue #91):** usuário com plano `apiEnabled`, uma chave válida e `Subscription.expiresAt` de ontem.
`GET /api/v1/public-api/products/random` com `X-API-Key` responde 200 em vez de 403.

**Impacto:** acesso pago de graça; a cota mensal da API continua valendo para quem deveria estar bloqueado por falta
de pagamento. Severidade: média (ambas as issues).

## What Changes

- `PlanAccessService` ganha um método novo, `hasApiAccess(userId): Promise<{ hasAccess: boolean;
  maxApiRequestsPerMonth: number | null }>`, seguindo o padrão booleano de `hasAutomationAccess` mas devolvendo
  também o limite mensal do plano (ver `design.md` sobre por que o limite sai daqui em vez de o guard consultar o
  plano de novo).
- `ApiKeyGuard` para de fazer `select` de `user.subscription` na consulta da própria `ApiKey` e passa a chamar
  `PlanAccessService.hasApiAccess(apiKey.userId)` para decidir o 403 de "plano sem API" e o limite da cota mensal.
  A lógica de contagem de `ApiKeyRequestLog` (específica de API key, não um limite de plano genérico) continua no
  guard.
- `api-key.guard.subscription-expiry.qa.spec.ts` passa de `it.failing` para `it`, com a injeção do `PlanAccessService`
  atualizada.
- `public-api.http.spec.ts` ganha um `PlanAccessService` (real com Prisma falso, ou mock equivalente) nos providers
  do `TestingModule`, já que o `ApiKeyGuard` passa a depender dele.
- Fora de escopo: um job que mude `Subscription.status` para `EXPIRED` quando `expiresAt` passa (mencionado nas
  issues como causa raiz de o `status` nunca se corrigir sozinho, mas é um problema maior de todo o domínio de
  assinaturas, não só da API key — fica para uma change futura); escopos por chave de API, limite de chaves por
  usuário e cota atômica via Redis (escopo de `harden-api-keys-and-pii-retention`); revogação de chaves ao desativar
  conta (escopo de `enforce-account-deactivation`).

## Capabilities

### New Capabilities

- `api-key-plan-access`: o `ApiKeyGuard` decide acesso à API pública (vigência da assinatura e flag `apiEnabled` do
  plano) exclusivamente via `PlanAccessService`, nunca por consulta própria a `Subscription`/`Plan`.

### Modified Capabilities

(nenhuma — ainda não existe uma capability arquivada para o guard de API key; as duas changes abertas que também o
tocam, listadas abaixo, também partem de `New Capabilities`.)

## Impact

- `packages/backend/src/modules/shared/plan-access/plan-access.service.ts` e
  `plan-access.service.spec.ts` (método novo).
- `packages/backend/src/modules/api-keys/guards/api-key.guard.ts` (consulta e checagem).
- `packages/backend/src/modules/api-keys/guards/api-key.guard.subscription-expiry.qa.spec.ts` (`it.failing` → `it`).
- `packages/backend/src/modules/api-keys/public-api.http.spec.ts` (novo provider no `TestingModule`).
- `packages/backend/src/modules/api-keys/api-keys.module.ts` (importar `PlanAccessModule`).
- Banco/migrations/env: nenhum.
- Frontend: nenhum.

## Coordenação com changes abertas (conferido em 2026-11-06)

- **`harden-api-keys-and-pii-retention`** (não implementada) também edita `api-key.guard.ts`: troca a cota mensal por
  um contador Redis atômico por usuário, adiciona escopos por chave e limite de chaves ativas. Esta change não mexe
  em cota, escopo nem Redis — só na checagem de vigência da assinatura/plano. Quem for aplicada primeiro deixa o
  `select` e a chamada a `PlanAccessService.hasApiAccess` prontos para a outra: a troca da cota por Redis consome o
  `maxApiRequestsPerMonth` que `hasApiAccess` já devolve, sem precisar de outra consulta a `Plan`.
- **`enforce-account-deactivation`** (não implementada) também edita `api-key.guard.ts`: adiciona a checagem de
  `user.isActive` na mesma consulta da `ApiKey`, recusando com a mesma mensagem de "chave inválida". Esta change não
  mexe em `isActive`. As duas mudanças ficam em blocos diferentes do guard (a de `isActive` é um 401 antes da
  identificação completa da chave; esta é o 403 de plano depois); aplicar uma depois da outra e resolver o conflito
  textual no `select` e no corpo do método, sem duplicar a chamada ao Prisma.
- Nenhuma das duas changes acima está implementada nem tem branch aberta (`git ls-remote --heads origin | grep -i
  api-key` vazio em 2026-11-06), então não há conflito de trabalho em andamento — só de arquivos quando forem
  implementadas.
