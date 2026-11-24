## 0. Antes de implementar

- [ ] 0.1 A #68 (branch `fix/publish-cadence`, de outra sessão) acrescenta `RedisService` como sétimo parâmetro do
  construtor de `CampaignsService` e muda `requestRunOnce`. Esta change não toca nesses pontos, mas os testes sim
  (módulo de teste de `campaigns.service.spec.ts`). Se o PR da #68 já estiver na `develop`, partir dela; senão,
  rebasear antes do PR.

## 1. Schema (agente: backend; revisão: migrations)

- [ ] 1.1 `schema.prisma`: `Campaign.repeatCooldownHours Int @default(24)`. Gerar a migration aditiva
  (`ALTER TABLE "Campaign" ADD COLUMN "repeatCooldownHours" INTEGER NOT NULL DEFAULT 24;`, sem `DROP` nem rewrite).
  Verificar: `yarn --cwd packages/backend prisma validate` e `yarn --cwd packages/backend prisma:generate`.

## 2. Testes vermelhos (agente: backend)

Em `campaigns/campaigns.service.spec.ts` (Prisma mockado, como o resto do arquivo):

- [ ] 2.1 Três produtos elegíveis e janela de 24 h: três `runOnce` seguidos publicam três produtos distintos, em ordem
  de score (o mock de `salesPost.findMany` devolve os posts das execuções anteriores).
- [ ] 2.2 Todos dentro da janela: devolve `{ outcome: 'SKIPPED', reason: 'ALL_RECENTLY_POSTED' }`, e
  `salesPost.create`, o publisher e `assertCanPublish` em modo de consumo não são chamados.
- [ ] 2.3 Post `FAILED` na janela não bloqueia; post `CANCELED` bloqueia.
- [ ] 2.4 Produto de maior score sem link do dono: publica o próximo, e a mensagem contém o link rastreável dele.
  Nenhum produto com link: `SKIPPED` com `NO_LINK`.
- [ ] 2.5 Link de outro usuário: a consulta de `getOwnedForRun` mantém `affiliateLinks: { where: { userId } }`, e a
  consulta da janela usa `where` com `campaignId` e `userId` (asserção no argumento do mock).
- [ ] 2.6 Filtros sem match: `SKIPPED` com `NO_PRODUCT_MATCH` (substitui os testes que esperavam
  `NotFoundException`). Template com cupom e nenhum cupom válido: `SKIPPED` com `NO_VALID_COUPON`.
- [ ] 2.7 `campaign-run.processor.spec.ts`: execução pulada resolve (não rejeita) e devolve o motivo.
- [ ] 2.8 DTO: `repeatCooldownHours` 0 e 721 reprovam; 1, 24 e 720 passam; ausente fica `undefined` (o banco aplica o
  padrão).
  Verificar: `yarn --cwd packages/backend jest --maxWorkers=2 campaigns` falha só nos casos novos.

## 3. Implementação (agente: backend)

- [ ] 3.1 `selectBestOffer` devolve os candidatos ordenados ou o motivo, sem lançar; `runOnce` aplica as etapas de
  link e janela (uma consulta `salesPost.findMany`, D2) e devolve `CampaignRunResult` (D3).
- [ ] 3.2 Remover o fallback `trackedLink = ''` e `marketplace: ''`: a etapa de link garante `existingLink`.
- [ ] 3.3 `create-campaign.dto.ts`: `repeatCooldownHours` opcional com `@IsInt() @Min(1) @Max(720)` no create e no
  update. Conferir se o `select` de leitura da campanha devolve o campo.
- [ ] 3.4 Log `warn` da execução pulada com `campaignId` e `reason`, sem e-mail nem nome.
  Verificar: `yarn --cwd packages/backend jest --maxWorkers=2 campaigns` verde, `yarn --cwd packages/backend
  type-check` e `yarn --cwd packages/backend lint:check`.

## 4. Fechamento

- [ ] 4.1 Suíte completa do backend (`--maxWorkers=2`) verde.
- [ ] 4.2 `openspec validate campanha-selecao-elegivel --strict`.
- [ ] 4.3 PR para `develop` com `Refs #125`, avisando a mudança de comportamento (campanha sem link para de
  publicar), a migration e o que não foi testado (Postgres e BullMQ reais).
