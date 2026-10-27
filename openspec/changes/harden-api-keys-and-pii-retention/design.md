## Context

A cota da API é conferida por contagem de linhas de log escritas depois da resposta; chaves não têm escopo nem limite
por usuário; quatro tabelas guardam IP e/ou user-agent sem prazo; três escritas seguem o padrão "lê com dono, escreve
por id". Não há agendador no repositório (`@nestjs/schedule` não é dependência); `bullmq` e `@nestjs/bullmq` já são, e a
conexão BullMQ global é configurada em `campaigns.module.ts`.

## Decisions

- **Cota atômica com `INCR` em Redis, por usuário e mês.** Chave `api-quota:<userId>:<AAAA-MM>`. Fluxo: se a chave não
  existe, semeia com `SET ... NX EX <segundos até o fim do mês + 1 dia>` usando a contagem de `ApiKeyRequestLog` do mês
  (de todas as chaves do usuário); depois `INCR`; se o resultado passar de `maxApiRequestsPerMonth`, recusa com 403.
  O `INCR` é atômico, então uma rajada concorrente de 2L requisições libera exatamente L. Não há `DECR` ao recusar: o
  contador acima do limite continua recusando, e não precisa ser exato depois de estourado. O semeio cobre um flush ou
  reinício do Redis. Alternativa rejeitada: `SELECT ... FOR UPDATE` no banco por requisição, que serializa toda a API
  pública numa linha e custa uma ida ao Postgres por chamada.
- **Por usuário, não por chave.** A cota é do plano (`Plan.maxApiRequestsPerMonth`); contar por chave permitia
  multiplicá-la criando chaves. O `requestsCount` e os logs por chave continuam existindo para estatística; só deixam de
  ser a fonte da cota. Mudança de comportamento para quem tem várias chaves: o total delas passa a dividir a mesma cota
  (era multiplicado por N).
- **Falha fechada.** Redis fora = 503 na API pública (o throttler `api-key` já depende do mesmo Redis e falha rápido, ver
  `app.module.ts`). Falhar aberto equivaleria a cota infinita durante a queda.
- **Escopos como enum em array na própria linha.** `ApiKey.scopes ApiKeyScope[]` com padrão igual a todos os escopos:
  chaves existentes e novas sem `scopes` continuam com o acesso de hoje (o MCP em `packages/mcp` e clientes atuais não
  quebram); o princípio do menor privilégio fica disponível sem ser imposto de cara. Um decorator
  (`@RequiresApiKeyScope(...)`) em cada controller de `public-api`, lido pelo `ApiKeyGuard` via `Reflector`. **Rota
  coberta pelo `ApiKeyGuard` sem escopo declarado é negada (403)**: o padrão seguro para o próximo endpoint que alguém
  esquecer. Alternativa rejeitada: tabela `ApiKeyScopeGrant` (juntas e migration maior sem ganho para três escopos).
- **Limite de chaves ativas: 10, constante no service.** "Ativa" = não revogada e (sem `expiresAt` ou `expiresAt` no
  futuro). Contar e criar na mesma `$transaction` interativa, com `SELECT id FROM "User" WHERE id = $1 FOR UPDATE`
  antes da contagem: duas criações simultâneas do mesmo usuário se enfileiram e não ultrapassam o limite. Constante, não
  variável de ambiente: não é decisão de operação por ambiente.
- **Retenção por anulação, não por exclusão.** `ip` e `userAgent` viram `NULL`; as linhas ficam. Cliques e visualizações
  alimentam contagens (analytics não lê `ip`: confirmado por busca no módulo), e `AuditLog` precisa existir como
  trilha. Alternativa rejeitada: truncar o IP (zerar o último octeto): continua dado pessoal para o titular em muitos
  contextos, deixa o job menos simples de tornar idempotente (reexamina todas as linhas antigas a cada execução) e
  nenhum consumidor atual precisa do IP parcial.
- **Dois prazos.** `PII_RETENTION_DAYS` (padrão 90) para cliques, visualizações e logs de uso de chave;
  `AUDIT_LOG_PII_RETENTION_DAYS` (padrão 365) para `AuditLog`, que sustenta a detecção de novo dispositivo
  (`isNewDeviceOrIp`) e a investigação de incidente. Limites Zod: inteiro entre 7 e 3650. Depois do prazo do `AuditLog`,
  o primeiro login a partir de um dispositivo conhecido parece "novo" uma vez (aceito e documentado).
- **Job BullMQ repetível, não `@nestjs/schedule`.** `Queue.upsertJobScheduler('pii-retention', { pattern: '0 3 * * *' })`
  registra um agendador único no Redis, então só uma instância executa a cada ciclo mesmo com várias réplicas do
  backend; com `@nestjs/schedule` cada réplica rodaria o mesmo cron. Sem dependência nova. Fila `pii-retention`, worker
  no mesmo processo.
- **Lotes e idempotência.** Cada tabela é processada por `UPDATE ... WHERE id IN (SELECT id ... WHERE "createdAt" < corte
  AND ("ip" IS NOT NULL OR "userAgent" IS NOT NULL) LIMIT 5000)` repetido até `0` linhas afetadas. Uma segunda execução
  não encontra linhas e termina. `AffiliateLinkClick`, `ApiKeyRequestLog` e `AuditLog` já têm índice em `createdAt`;
  `ProductViewLog` não tem e ganha um (migration aditiva).
- **Escrita escopada com leitura mantida onde o resultado depende dela.** `markAsRead` e `revoke` ainda precisam
  distinguir "já estava lida/revogada" (mensagem ou 403 atuais), então mantêm um `findFirst` escopado, mas a **escrita**
  passa a `updateOwned` (`updateMany` sobre `{ id, userId }` com `count === 1`). Uma corrida só reescreveria
  `readAt`/`revokedAt` do próprio dono. A reconexão do TikTok Shop usa `updateOwned` com `notFoundMessage` e cai no
  `create` apenas quando a leitura escopada não achou conexão.

## Risks / Trade-offs

- [Redis em queda bloqueia a API pública] -> aceito e já é o comportamento do throttler; o health check `/status` expõe a
  queda.
- [Quem tinha várias chaves para somar cota passa a dividir uma só] -> correção do comportamento, comunicar no changelog.
- [Anular IP apaga evidência de abuso antiga] -> 90 dias cobre a janela de investigação típica; o `AuditLog` (365 dias)
  guarda o que importa para segurança de conta. O dono pode ajustar os prazos.
- [Job diário pesado em tabela grande na primeira execução] -> lotes de 5000 com pausa curta entre eles; roda de
  madrugada. Verificar o tempo na primeira execução em produção (tarefa do `devops`).
- [Chaves existentes ganham `scopes` com todos os escopos] -> preservado de propósito; reduzir escopos é opt-in do usuário
  (ou de uma change futura de UI).
