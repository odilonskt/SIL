## Context

`Payment.amount` é `Float` e não há coluna de moeda; `Payment.userId` é opcional (`onDelete: SetNull`, registro
financeiro sobrevive à conta). `AuditLog`, `RequestLog` e `ApiKeyRequestLog` já existem com nomes de campo de IP
diferentes (`ip`, `ipAddress`, `ip`). `RolesGuard` + `@Roles` já são o padrão de rota.

## Decisões

1. **Moeda: BRL único, rotulado.** Alternativa: adicionar coluna `currency` e agrupar por moeda. Rejeitada nesta
   entrega: exige migration e backfill, e nenhum provedor atual cobra fora de BRL. Valor exibido leva o rótulo BRL;
   conversão nunca. Migração de `Float` para `Decimal` também fica fora (risco de arredondamento registrado).
2. **Só ADMIN vê valores.** Alternativa: ANALYST também. Escolha mais restritiva e reversível (ampliar o `@Roles`
   depois é uma linha). Fica como pergunta aberta.
3. **Mascaramento no serviço, não no front.** Uma função única (`maskIp`, `maskUserAgent`) usada pelos três logs, com
   `select` explícito; nunca se devolve `metadata` bruto. O front nunca recebe o dado completo se o papel não for
   `ADMIN`.
4. **Auditoria obrigatória e antes do retorno** nas consultas financeiras e ações de escrita; ações de escrita falham
   se o `AuditLog` falhar (mesma transação quando possível). Consultas só de leitura de log também são auditadas para
   ADMIN.
5. **Reenvio de e-mail sem envio em massa**: endpoint recebe um `userId` por chamada; limite por cliente via
   contador (Redis ou contagem de `AuditLog` na janela), valor em `env.schema.ts`. Depende de #164/#165/#166; em
   produção depende de #161 (provedor). Até lá a ação existe atrás da camada, com fila e log sem dado pessoal.
6. **Reuso de issues**: #109 (agregações), #111 (cliente e ajuste), #139 (front de negócio). Esta change as
   referencia e só acrescenta logs, extrato/CSV e reenvio.

## Riscos

- Busca em `RequestLog` sem índice por `createdAt`/`endpoint` pode ser lenta: período máximo obrigatório e índice
  em migration nova.
- `fix-payment-webhook-idempotency` ainda não grava `REFUNDED`; sem ele o extrato não mostra reembolso.
- Retenção de logs indefinida (pergunta aberta; ver `harden-api-keys-and-pii-retention`).

## Ordem de entrega

Fases 1 e 4 primeiro (dados já existem), depois 2, 3 e 5. Fase 6 fica fora.

## Perguntas abertas

1. Quais papéis veem valores (esta spec: só ADMIN)?
2. Moedas suportadas e migration de moeda/Decimal em `Payment` (esta spec: BRL único).
3. Retenção de logs e alinhamento com `harden-api-keys-and-pii-retention`.
4. Decisão fiscal: emissor oficial, quem emite, NFS-e municipal, dados fiscais do cliente, retenção.
5. Envio de e-mail em produção depende de #161.
6. (Clientes, #813, BR-ADM-001) "Cancelados": qual evento conta? Depende de #102.
7. (Clientes) "Conversão teste→pago": existe teste no produto e qual campo o marca?
8. (Clientes) "Ativo" é `isActive` ou uso recente?
9. (Clientes) SUPPORT/ANALYST veem contagens agregadas ou só ADMIN?
