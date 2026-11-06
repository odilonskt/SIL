## Context

`approve`, `reject` e `dispatch` precisam de uma forma de "só eu processo isto agora" que sobreviva a duas
requisições HTTP concorrentes e a dois workers do BullMQ processando o mesmo job (ou dois jobs do mesmo post, antes
do `jobId` determinístico existir). O mecanismo escolhido precisa continuar correto mesmo com Redis fora do ar — é
exatamente o caso que `RedisService.claimOnce` **não** cobre.

## Decisões

1. **Claim por compare-and-set no Postgres, não lock Redis.** `RedisService.claimOnce` (usado em
   `affiliate-links.service.ts` e `products.service.ts`) falha aberto: `catch { return true }`
   (`redis.service.ts:24-27`), documentado como proposital ("Falha rápida: com Redis fora, claimOnce não pode travar
   a requisição pública"). Isso é aceitável para dedupe de clique (perder a proteção só infla uma métrica), mas é
   **errado** para claim de publicação: com Redis fora, duas chamadas concorrentes de `claimOnce` devolveriam `true`
   para as duas, e é exatamente o duplo envio que a issue #67 quer eliminar. Por isso o claim de `approve`/`reject`/
   `dispatch` usa só o Postgres (`updateMany` com `count === 1`), que continua correto independente do Redis.
   Alternativa rejeitada: lock Redis (`SET NX` sem fail-open) — exigiria mudar a semântica de `claimOnce` para falhar
   fechado só aqui (dois comportamentos para a mesma função, confuso) ou um método novo no `RedisService`; e ainda
   deixaria o dispatch bloqueado se o Redis cair no meio de um disparo em andamento (sem timeout de banco embutido).
2. **`approve`/`reject`: compare-and-set direto, sem coluna nova.** `updateMany({ where: { id, userId, status:
   'DRAFT' }, data: { status: <novo> } })`; `count !== 1` lança `ConflictException` (409) — o post já não está mais
   em `DRAFT` (foi aprovado/rejeitado por outra requisição, ou nunca existiu/não é do usuário, caso em que
   `getOwnedDraft` já teria lançado 404 antes). Sem migração: o enum e as colunas já existem, só o `where` muda.
3. **`dispatch`: claim por alvo com uma coluna nova, `SalesPostTarget.claimedAt DateTime?` (nullable).** Antes de
   chamar `publish` num alvo, `dispatch` faz `updateMany({ where: { id: target.id, status: 'SCHEDULED', OR: [{
   claimedAt: null }, { claimedAt: { lt: new Date(Date.now() - CLAIM_TTL_MS) } }] }, data: { claimedAt: new Date() }
   })`; só processa o alvo se `count === 1`. Ao gravar o resultado (sucesso, falha permanente ou falha transitória
   que volta a `SCHEDULED`), o mesmo `$transaction` grava `claimedAt: null` — o claim dura só o tempo do `publish`
   mais a escrita do resultado, não até o próximo retry. `CLAIM_TTL_MS` (constante interna, 5 minutos — não precisa
   de env, é só uma rede de segurança contra worker morto no meio do `publish`, análogo a `STATE_TTL_MS` do TikTok
   Shop) garante que um worker morto nunca trava o alvo pra sempre; o sweeper do #60 reenfileira o job (que, ao
   rodar de novo, vê `claimedAt` expirado e reclama o alvo). Alternativa rejeitada: um novo valor de
   `SalesPostStatus` (ex.: `PUBLISHING`) — exigiria ensinar `assertValidSalesPostTransition` e todo código que lê
   `status` sobre um estado que nunca deveria aparecer no post (só no alvo), e não dá um mecanismo de "destravar
   sozinho" sem mais uma coluna de qualquer forma (quando o claim expira, teria que voltar pra `SCHEDULED` por um job
   separado). A coluna `claimedAt` dá o mesmo resultado com uma migração aditiva simples e nenhuma mudança na
   máquina de estados.
4. **`dispatch` ganha um retorno antecipado explícito.** Se `salesPost.status !== 'SCHEDULED'` (post ainda `DRAFT`,
   já `CANCELED`, já `SENT`/`FAILED` de um disparo anterior), `dispatch` loga e retorna sem tocar em nenhum alvo —
   mesmo que, hoje, o filtro `where: { status: 'SCHEDULED' }` dos alvos já torne isso um no-op na prática (alvo
   `CANCELED` nunca é lido). O retorno explícito documenta a garantia e evita depender só do efeito colateral do
   filtro (ex.: se um dia um alvo ficar `SCHEDULED` por engano com o post já `CANCELED`).
5. **`enqueue` ganha `jobId: sales-post-dispatch:<salesPostId>`.** BullMQ não duplica um job ativo/esperando com o
   mesmo `jobId`; como cada `SalesPost` é aprovado e enfileirado uma única vez no fluxo normal (a corrida do item 2
   já impede um segundo `approve` bem-sucedido), isso é defesa em profundidade — cobre qualquer outro caminho futuro
   que chame `enqueue` de novo para o mesmo post (como o sweeper do #60) sem criar um segundo job em paralelo.
6. **Fan-out: lotes de tamanho fixo, sem nova dependência.** `dispatch` processa os alvos reivindicados em grupos de
   `DISPATCH_BATCH_SIZE` (constante interna, 5) com `Promise.all` por lote, em vez de uma função de limite de
   concorrência (`p-limit` não está no `package.json`; não vale adicionar uma dependência só para isso). O resultado
   por alvo não muda: só a ordem de quando cada `publish` é chamado.
7. **Quota por post, não por alvo — decisão registrada, não implementada aqui.** A issue #71 pergunta se a cota
   mensal deveria contar por alvo (um post com 10 canais consumiria 10) ou se o teto certo é limitar conexões por
   plano. Decisão: **nenhuma das duas nesta change** — `@ArrayMaxSize` no DTO já põe um teto fixo no fan-out de um
   post só (defesa contra "uma unidade de quota, centenas de envios"), e mudar o que a quota mensal conta é uma
   mudança de contrato de cobrança que pertence a uma decisão de produto própria, não a um "enquanto estou aqui".
   Risco aceito: um plano com muitas conexões ainda pode gerar mais envios reais por mês do que publicações
   contadas; registrado para revisão futura se virar abuso de fato.
8. **Cadência por canal: sem teto novo para plano com `maxPublicationsPerMonth = null`.** A issue #68 pergunta se o
   tier `ENTERPRISE` (único com `limit == null` no seed) deveria ganhar um teto diário/por hora novo.
   Decisão: **não nesta change** — `assertPublishCadence` já impede inundar um canal específico independente do
   plano (o intervalo mínimo não olha `maxPublicationsPerMonth`), que é o risco concreto citado na issue (ban do
   canal pelo provedor). Um teto de volume total por dia exigiria um campo novo em `Plan` e uma política comercial
   (quanto, por tier) que não está definida; fica como melhoria futura caso a cadência por canal se mostre
   insuficiente na prática. **Esta é uma decisão de produto; o dono deve confirmar.**

## Riscos

- Claim por `claimedAt` com TTL de 5 minutos: um disparo cuja chamada de `publish` demore mais que isso (rede muito
  lenta) pode ter o alvo reclamado por um segundo worker antes do primeiro terminar — duplicata residual aceita (o
  mesmo risco at-least-once já documentado em `make-sales-post-dispatch-retry-safe/design.md` para falha de rede com
  resposta perdida), mitigado por `publish` dos 11 publishers usarem `fetch` sem streaming longo.
- Merge com `reconcile-campaign-scheduler-and-connection-cascade` no mesmo `dispatch` e no mesmo
  `social-connections.service.ts` — aplicar esta change primeiro (ela é dependência explícita da #69/#70 na issue
  #67: "anterior ao #60, cujo sweeper... depende deste claim").
