## Context

`runOnce(userId, campaignId, jobId?)` roda só dentro do `CampaignRunProcessor` (o `POST /campaigns/:id/run-once`
enfileira e responde 202). A campanha chega por `getOwnedForRun`, que já traz `products[].product.affiliateLinks`
filtrado por `where: { userId }`, então o link de outro usuário nunca está na memória. `SalesPost` não tem
`productId`: o produto de um post da campanha é `SalesPost.affiliateLink.productId`. Depois desta change todo post
de campanha nasce com `affiliateLinkId`, porque a etapa (3) exige link.

## Decisions

### D1. Funil em ordem fixa; o motivo é a etapa que esvaziou

```
produtos da campanha
  -> aprovados e dentro dos filtros (preço, desconto, nota)  vazio: NO_PRODUCT_MATCH
  -> com cupom válido (só se o template usa cupom)            vazio: NO_VALID_COUPON
  -> com AffiliateLink do dono                                 vazio: NO_LINK
  -> fora da janela de repetição                               vazio: ALL_RECENTLY_POSTED
  -> maior score
```

A ordem vai do mais barato e mais estável para o que depende do histórico, e o motivo aponta o que o usuário pode
corrigir (filtros, cupom, gerar link ou só esperar). A etapa da nota mínima continua dentro de `selectBestOffer`,
porque precisa do `groupBy` de `feedback`; ela também devolve `NO_PRODUCT_MATCH`.

### D2. Janela de repetição por campanha, contando posts que não falharam

Consulta única por execução, escopada pelo dono:

```ts
prisma.salesPost.findMany({
  where: {
    campaignId, userId,
    createdAt: { gte: new Date(now - repeatCooldownHours * 3_600_000) },
    status: { not: 'FAILED' },
    affiliateLink: { productId: { in: candidateIds } },
  },
  select: { affiliateLink: { select: { productId: true } } },
});
```

- Contam `DRAFT`, `SCHEDULED`, `SENT` e `CANCELED`. Um rascunho rejeitado (`CANCELED`) conta: o dono já recusou
  aquele produto e não deve recebê-lo de novo a cada tick.
- `FAILED` não conta: o anúncio não chegou ao canal, então repetir o produto não é spam.
- Usa o índice `@@index([campaignId])` que já existe. O volume é pequeno (no máximo um post por intervalo da
  campanha na janela), então não precisa de índice novo.
- Padrão de 24 h: com intervalo mínimo de 5 min, uma campanha de 3 produtos publica os 3 e pula até o dia seguinte.
  O teto de 720 h (30 dias) evita um valor que, na prática, desliga a campanha sem avisar.

### D3. Execução pulada é retorno, não exceção

`runOnce` passa a devolver uma união discriminada:

```ts
type CampaignRunResult =
  | { outcome: 'POSTED'; salesPost: {...}; product: { id: string; name: string } }
  | { outcome: 'SKIPPED'; reason: CampaignSkipReason };
```

O BullMQ grava o retorno em `job.returnvalue` e não retenta job concluído. Exceção continua reservada a falha real
(campanha não encontrada ou inativa, plano sem acesso, cota estourada, falha de publicação), que deve, sim, aparecer
como job falho. O log da execução pulada é `warn` com `campaignId` e `reason`, sem dados do usuário.

Alternativa descartada: `UnrecoverableError` do BullMQ. Ele marca o job como falho, o que mistura "nada a fazer"
com "quebrou" nos mesmos logs que a change quer limpar.

### D4. Escolha entre elegíveis continua por score

Nenhum sorteio. O cooldown já cria o rodízio (o melhor sai, o segundo melhor entra no tick seguinte) e o
comportamento fica determinístico e testável.

## Risks / Trade-offs

- **Corrida entre execuções da mesma campanha:** um `run-once` manual simultâneo a um tick agendado pode escolher o
  mesmo produto, porque os dois leem a janela antes de qualquer um gravar. Fechar isso exige lock por campanha
  (Redis) ou claim no banco. Fica como risco aceito: o agendador enfileira um job por intervalo, e o caso exige
  clique manual no mesmo segundo.
- **Mudança de comportamento no deploy:** campanhas ativas sem link do usuário param de publicar. O motivo `NO_LINK`
  fica no log e no job até a #122 e a UI mostrarem isso ao usuário.
- **Posts antigos sem `affiliateLinkId`** (os publicados com link vazio) não entram na janela. Isso é aceitável: eles
  saíram sem link e nada indica de qual produto eram.
