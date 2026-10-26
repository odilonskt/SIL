# Filas (BullMQ) e Jobs

Jobs têm dois problemas que endpoints HTTP não têm: rodam **depois** (o mundo mudou) e podem rodar **mais de uma vez** (retry, stall, crash depois do efeito e antes do ack). BullMQ garante *at-least-once*, não *exactly-once*.

## 1. Idempotência

### Camada 1: não enfileirar duplicado
```typescript
await queue.add('dispatch', { salesPostId, slot }, {
  jobId: `dispatch:${salesPostId}:${slot}`, // BullMQ ignora add com jobId já existente
  attempts: 5, backoff: { type: 'exponential', delay: 10_000 },
  removeOnComplete: { age: 86_400 }, removeOnFail: { age: 7 * 86_400 },
});
```

### Camada 2: estado no banco (fonte da verdade)
A forma mais robusta: um registro de "entrega" com constraint única e máquina de estados.

```prisma
model Dispatch {
  id          String   @id @default(cuid())
  salesPostId String
  slot        DateTime
  statusCode  String   @default("PENDING") // FK para tabela dispatch_status (PENDING | SENDING | SENT | FAILED)
  status      DispatchStatus @relation(fields: [statusCode], references: [code], onDelete: Restrict)
  externalId  String?
  @@unique([salesPostId, slot])
}
```

```typescript
async process(job: Job<DispatchJobDto>) {
  const { salesPostId, slot } = await this.validatePayload(job.data);

  // "claim" atômico: só um worker transita PENDING/FAILED -> SENDING
  const { count } = await this.prisma.dispatch.updateMany({
    where: { salesPostId, slot, statusCode: { in: ['PENDING', 'FAILED'] } },
    data: { statusCode: 'SENDING' },
  });
  if (count === 0) return; // já enviado ou em andamento

  try {
    await this.revalidate(salesPostId);          // ver seção 2
    const externalId = await this.publisher.publish(salesPostId, {
      idempotencyKey: `${salesPostId}:${slot.toISOString()}`, // se a API externa suportar
    });
    await this.prisma.dispatch.update({ where: { salesPostId_slot: { salesPostId, slot } }, data: { statusCode: 'SENT', externalId } });
  } catch (e) {
    await this.prisma.dispatch.update({ where: { salesPostId_slot: { salesPostId, slot } }, data: { statusCode: 'FAILED' } });
    throw e;
  }
}
```

Registros presos em `SENDING` (worker morreu no meio) precisam de um job de reconciliação com timeout, que consulta a plataforma externa quando possível antes de reenviar.

### Por que não "redis.get → publica → redis.setex"
Dois workers leem "não processado" ao mesmo tempo e ambos publicam. Se for usar Redis, adquira antes: `SET dispatch:{key} 1 NX EX 86400` — só quem recebe `OK` segue. Ainda assim, se o worker crashar depois de publicar e antes de marcar, o banco é mais confiável.

## 2. Revalidar tudo no momento da execução

O payload do job é um **pedido**, não uma autorização. No início do processamento:

```typescript
private async revalidate(salesPostId: string) {
  const post = await this.prisma.salesPost.findUnique({
    where: { id: salesPostId },
    include: { campaign: { select: { statusCode: true, userId: true } } },
  });
  if (!post) throw new UnrecoverableError('Post removido');
  if (post.campaign.statusCode !== CampaignStatusCode.ACTIVE) throw new UnrecoverableError('Campanha pausada');
  await this.planAccess.assertCanPublish(post.campaign.userId); // plano, créditos, conta ativa
  await this.connections.assertValid(post.campaign.userId, post.channel); // token OAuth ainda vale
}
```

- Guarde **IDs** no payload, não snapshots de dados/permissões (ficam velhos e o payload pode ser inspecionado no Redis).
- Nunca guarde tokens/secrets no payload do job.
- Consumo de crédito deve ser atômico (update condicional, ver `dados-prisma.md`), senão dois jobs simultâneos passam no limite.
- Use `UnrecoverableError` para falhas que retry não resolve (evita gastar tentativas e poluir métricas).

## 3. Refresh de tokens OAuth

- Job agendado (`@Cron` de `@nestjs/schedule`, ou repeatable job do BullMQ) que renova tokens que expiram em breve.
- **Com múltiplas instâncias, `@Cron` roda em todas.** Use repeatable job do BullMQ (uma execução) ou lock distribuído.
- Renove também *sob demanda*: antes de publicar, se `expiresAt` está perto, renove ali mesmo (com lock por conexão para não renovar duas vezes — alguns provedores invalidam o refresh token antigo na rotação).
- Processe em lotes com `take`, não `findMany` de tudo.
- Falha de refresh → marcar conexão como `NEEDS_REAUTH` e notificar o usuário **uma vez**, não a cada hora.
- Tokens cifrados em repouso.

## 4. Operação

- `concurrency` e `limiter` do Worker para respeitar rate limits das APIs externas.
- Logue `jobId`, `attemptsMade`, IDs de domínio — nunca o payload inteiro se puder conter dados pessoais.
- Endpoint/painel de filas (Bull Board) atrás de auth de admin; nunca exposto.
- Redis com senha, TLS e sem exposição pública.
