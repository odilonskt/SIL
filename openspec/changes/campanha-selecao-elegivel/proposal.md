## Why

A execução da campanha (`CampaignsService.runOnce`, `packages/backend/src/modules/campaigns/campaigns.service.ts`)
escolhe sempre o produto de maior score (`selectBestOffer`) e não olha o que a própria campanha já publicou. Com os
mesmos dados, cada tick republica o mesmo produto no mesmo canal: é o comportamento de spam que a regra do repo
proíbe. Além disso, quando o usuário não tem `AffiliateLink` para o produto escolhido, `trackedLink` vira `''` e a
mensagem sai publicada com o `{link}` vazio, um anúncio de venda sem link.

Quando nenhum produto serve, `runOnce` lança `NotFoundException`. No job agendado (`attempts: 3`, backoff
exponencial em `queue/campaign-queue.service.ts`), essa exceção vira job falho e é retentada três vezes sem
chance de dar certo, poluindo os logs de falha.

Issue: #125. Quem sente: o afiliado, cujo canal recebe o mesmo anúncio a cada intervalo ou um anúncio sem link, e o
dono da plataforma, pelo risco de banimento do canal e de reputação.

## What Changes

- **Funil de elegibilidade** antes de escolher a oferta. Um produto só é candidato se passar, nesta ordem: (1)
  aprovado e dentro dos filtros da campanha (preço, desconto, nota); (2) com cupom válido, quando o template usa
  variáveis de cupom (regra que já existe); (3) com `AffiliateLink` **do próprio dono da campanha**; (4) fora da
  janela de repetição da campanha. Entre os candidatos que sobram, vence o de maior score, como hoje. O cooldown
  produz o rodízio sozinho.
- **Janela de repetição configurável:** novo campo `Campaign.repeatCooldownHours` (inteiro, padrão 24, de 1 a 720).
  Um produto publicado por esta campanha nas últimas N horas não é escolhido de novo.
- **Execução pulada não é erro.** Se o funil esvazia, `runOnce` não cria `SalesPost`, não chama o publisher, não
  consome cota e devolve `{ outcome: 'SKIPPED', reason }`. `reason` é a etapa em que o conjunto esvaziou:
  `NO_PRODUCT_MATCH`, `NO_VALID_COUPON`, `NO_LINK` ou `ALL_RECENTLY_POSTED`. O job do BullMQ termina como concluído
  (sem retentativa) e o motivo fica no `returnvalue` do job e num log `warn`. Os dois `NotFoundException` de hoje
  (filtros e cupom) passam a ser execuções puladas.
- **Nunca publicar sem link:** com a etapa (3), a mensagem sempre tem link rastreável. O fallback `trackedLink = ''`
  sai do código.
- DTOs de criar e atualizar campanha aceitam `repeatCooldownHours` opcional (`@IsInt`, `@Min(1)`, `@Max(720)`).

## Capabilities

### New Capabilities

- `campaign-offer-selection`: como a execução de uma campanha escolhe a oferta a publicar (elegibilidade, janela de
  repetição, rodízio) e como registra uma execução pulada.

### Modified Capabilities

- Nenhuma. `sales-post-lifecycle` não muda: uma execução pulada não cria post.

## Impact

- **Código:** `campaigns/campaigns.service.ts` (`runOnce`, `selectBestOffer`), `campaigns/dto/create-campaign.dto.ts`
  (create e update), `campaigns/queue/campaign-run.processor.ts` (sem mudança de lógica, só o tipo do retorno) e as
  specs `campaigns.service.spec.ts` e `campaign-run.processor.spec.ts`.
- **Schema:** `Campaign.repeatCooldownHours Int @default(24)`. A migration é aditiva (`ADD COLUMN ... NOT NULL
  DEFAULT 24`; no Postgres 11+ isso não reescreve a tabela). Passa pela revisão do agente `migrations`.
- **Contrato da API:** `POST /campaigns` e `PATCH /campaigns/:id` aceitam `repeatCooldownHours`; valor fora de 1 a
  720 devolve 400. `POST /campaigns/:id/run-once` continua respondendo 202 (só enfileira).
- **Comportamento observável:** campanhas que hoje republicam o mesmo produto passam a pular execuções até o
  cooldown vencer. Campanhas cujos produtos não têm link do usuário param de publicar. É o objetivo, mas o dono deve
  saber antes do deploy.
- **Fora de escopo:** gerar link automaticamente (depende da decisão sobre `Product.url`, #121); gravar a execução
  em `CampaignRun` (#122: até lá o motivo fica só no job e no log); UI do campo e do motivo (issue `[frontend]`
  separada); cota atômica (#63); escape de HTML por canal (#72).
