## Why

Hoje não há como o time analisar o serviço em um lugar só: bots, logs, clientes, faturamento e extrato. O que existe
(lido no código):

- `packages/frontend/src/app/admin/{users,bots,products,support,coupons}/page.tsx` são wrappers curtos; há base para
  plugar seções.
- O backend já tem `RolesGuard` + `@Roles(...)` (ex.: `health.controller.ts` com `@Roles('ADMIN')`,
  `analytics.controller.ts` com `@Roles('ADMIN','ANALYST')`). O enum `Role` tem `USER, ADMIN, SUPPORT, ANALYST`.
- Modelos de dados (`schema.prisma`): `AuditLog` (`action, entity, entityId, userId, ip, userAgent, createdAt`),
  `RequestLog` (`userId, apiKeyId, botId, ipAddress, userAgent, endpoint, method, statusCode, responseTimeMs, metadata
  Json`), `ApiKeyRequestLog` (`apiKeyId, endpoint, statusCode, ip, createdAt`) e `Payment` (`userId?, provider,
  externalReference, amount Float, status PENDING|CONFIRMED|FAILED|REFUNDED, createdAt`).
- Não existe modelo de nota fiscal nem de recibo. `Payment` **não tem coluna de moeda** e `amount` é `Float`.
- Já existem issues que cobrem partes: #109 (back: MRR, churn, receita, uso por plano, saúde das integrações), #139
  (front desse painel) e #111 (back: visão do usuário, ajuste manual de assinatura, consulta da trilha de auditoria).
  Esta change **não as duplica**: usa-as nas fases 1, 3 e 4 e acrescenta só o que falta (logs, extrato, reenvio de
  recibo).

## What Changes

Painel de admin de operação entregue em fases:

1. **Serviço e bots**: saúde das integrações e filas, status e erros do Discord/Telegram, taxa de falha por canal
   (dados agregados; endpoints de saúde de #109).
2. **Logs**: busca paginada e filtrada em `AuditLog`, `RequestLog` e `ApiKeyRequestLog` (período, usuário, endpoint,
   status). IP e userAgent mascarados para quem não é ADMIN. Nunca expõe corpo de requisição, `metadata` bruto nem
   segredo.
3. **Clientes e usuários**: lista, detalhe, assinatura e trilha (#111); ajuste manual de assinatura sempre auditado.
4. **Faturamento e extrato**: receita, MRR e churn (#109/#139) e **extrato** por cliente e período (lista de
   `Payment` com status, valor, plano) com exportação CSV sem injeção de fórmula; valores só do servidor, agrupados por
   BRL único (sem coluna de moeda hoje), sem conversão. Só `ADMIN` vê valores.
5. **Reenvio de recibo/extrato por e-mail**: ação do admin, 1 cliente por vez, limite de reenvios por cliente, tudo
   auditado, sem envio em massa. Usa a camada de e-mail (#164), templates (#165), preferências (#166) e a issue de
   cobrança (#313). Em produção depende da decisão #161.
6. **Notas fiscais (NF-e/NFS-e): fora desta entrega.** Não há emissor nem definição fiscal. Só se abre uma issue
   `[decisão]` com as perguntas; o painel não mostra a seção sem dado real.

Regras transversais: papel checado no servidor; toda consulta financeira e toda ação do admin gera `AuditLog`; front
com tokens de cor, acessível, textos nos 7 idiomas (ar, en, es, ja, ko, pt, zh) e estado vazio real.

**Fora de escopo**: emissão de nota fiscal; cobrança automática; campanha ou e-mail em massa; conversão de moeda;
edição ou remoção de logs; exportar logs; alterar o provedor de pagamento; corrigir o webhook (change
`fix-payment-webhook-idempotency`).

**Relação com outras changes abertas**:
- `fix-cross-user-data-exposure`: mesma regra de `select` explícito; as respostas novas desta change a seguem.
- `harden-api-keys-and-pii-retention`: define retenção de `ApiKeyRequestLog`/IP; a retenção de logs desta change
  deve seguir o que ela decidir (pergunta aberta).
- `fix-payment-webhook-idempotency`: passa a gravar `REFUNDED` e valida valor/moeda; o extrato e o MRR dependem de
  `Payment.status` correto. Pode ser entregue antes ou depois, mas o extrato mostra o que existir.

## Capabilities

### New Capabilities
- `admin-operations`: painel e API de administração de operação (serviço, logs, clientes, faturamento, extrato,
  reenvio de recibo).

### Modified Capabilities
Nenhuma (as specs existentes são `frontend-accessible-motion`, `marketplace-provider-registry`,
`owned-resource-writes`, `sales-post-lifecycle`).

## Impact

- Backend: novo módulo `packages/backend/src/modules/admin-operations/` (controllers `@Roles`, services com `select`
  explícito, DTOs com `class-validator`); reuso de `AuditLog` (sem migration nova para os logs); `PlanAccessService`
  para limites de plano; env novas (ex.: limite de reenvios) declaradas em `src/config/env.schema.ts`.
- Migration: índices de busca em `RequestLog`/`AuditLog` (`createdAt`, `endpoint`), nova, nunca editar existentes.
  Moeda e `Decimal` em `Payment` ficam fora (pergunta aberta).
- Frontend: seções em `packages/frontend/src/app/admin/`, componentes com tokens de cor, 7 arquivos em
  `packages/frontend/messages/`.
- Dependências: #109, #111, #139 (cobrem parte), #161, #164, #165, #166, #313 (e-mail).
- Revisão obrigatória de `security` e `reviewer` (pagamentos, PII, ação administrativa).
