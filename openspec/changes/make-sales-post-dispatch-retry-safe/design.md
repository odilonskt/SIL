## Context

`dispatch` hoje filtra alvos `status != SENT`, roda em `Promise.all` e converte toda falha em `FAILED` sem lançar.
O BullMQ só retenta quando o job lança. É preciso (a) nunca perder o resultado de um alvo por causa de outro,
(b) retentar só o que vale a pena e (c) não republicar em quem já enviou.

## Decisões

1. **Marcador de retry sem migração.** Alvo com falha transitória permanece `SCHEDULED` e `dispatch` passa a filtrar
   `status: 'SCHEDULED'`. Alternativa rejeitada: coluna `retryable` em `SalesPostTarget` (migração, e o filtro
   `status != SENT` retentaria falhas permanentes se a coluna fosse esquecida). Consequência: alvos `FAILED` de
   execuções anteriores a esta change não são mais retentados automaticamente (hoje não há retry manual).
2. **Última tentativa explícita.** O processor calcula
   `isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1)` e passa a
   `dispatch(id, correlationId, isLastAttempt)`. Sem isso, alvos transitórios ficariam `SCHEDULED` para sempre após a
   3a falha. A fórmula deve ser conferida contra o `bullmq` ^6 instalado por um teste do processor.
3. **Lançar também na última tentativa.** O job aparece como falho no BullMQ (visível em `removeOnFail`), com o estado
   já persistido como `FAILED`; não há retry depois, então não há efeito colateral.
4. **Erro inesperado = permanente.** `decrypt` que falha ou `publish` que lança (violação do contrato) vira `FAILED`
   sem retry: não dá para saber se o canal já recebeu a mensagem, e o risco de duplicata pesa mais que o de perder um
   envio. Falha de rede (`fetch` rejeitado) é `retryable` por exigência da issue; a duplicata possível quando a
   requisição chegou mas a resposta se perdeu é um risco aceito (at-least-once), sem chave de idempotência por canal.
5. **`runOnce` deduped.** Retoma só quando o post existente está `SCHEDULED` e a campanha não é `SEMI_AUTOMATIC`;
   publica com `existing.message` (não renderiza de novo, para o texto bater com o post gravado). A busca passa de
   `findUnique` por `campaignId_jobId` para `findFirst` com `userId`, `campaignId` e `jobId`. Sem trava contra dois
   workers no mesmo job: o BullMQ só entrega um job ativo por vez, e a recuperação de órfãos fica em issue própria.
6. **Classificação HTTP num helper.** `retryable = status === 429 || status >= 500`; um helper em `publishers/`
   (ex.: `publisher-errors.ts`) evita repetir a regra e as mensagens fixas nos 11 publishers.

## Riscos

- Duplicata residual no caso descrito em (4).
- Merge com `block-ssrf-in-channel-integrations` nos mesmos arquivos de publishers.
