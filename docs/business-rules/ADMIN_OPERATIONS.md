# Painel admin: métricas de clientes (BR-ADM)

Métricas de clientes para o painel de operação (issue #813). Change: `openspec/changes/add-admin-operations-panel/`
(requisito "Métricas de clientes"). Papéis: [USERS_AND_PERMISSIONS.md](USERS_AND_PERMISSIONS.md). Modelos: `User`,
`Subscription`, `Plan`, `AuditLog` (`prisma/schema.prisma`).

**Todas as definições abaixo estão "a confirmar pelo dono".** A implementação existe (issue #813); a definição de negócio segue pendente.

### BR-ADM-001 — Definição das métricas de clientes

- **Domínio:** Admin · **Tipo:** produto/dados · **Status:** contraditória · **Prioridade:** P1
- **Descrição (a confirmar pelo dono):**
  - **Total de clientes:** `User` com `role = USER`, sem filtro de data.
  - **Novos cadastros no período:** `User` com `role = USER` e `createdAt` nos últimos N dias (N em 7, 30, 90).
  - **Ativos:** `User` com `role = USER` e `isActive = true`. Não mede uso do produto.
  - **Inativos:** `User` com `role = USER` e `isActive = false` (conta desativada, ver BR-USER-004).
  - **Por plano:** contagem de `Subscription` com `status = ACTIVE` e `expiresAt` nulo ou futuro, agrupada por
    `Plan.tier`; clientes sem essa assinatura entram em "sem plano ativo".
  - **Cancelados:** **indisponível até a regra ser definida.** `Subscription.cancelAtPeriodEnd` e `canceledAt` são
    gravados pelo cancelamento, mas voltam a vazio no vencimento; a regra da métrica segue em aberto (#102). A API devolve `null` com `available: false`; a UI mostra "indisponível", nunca 0.
  - **Conversão teste→pago:** **indisponível até a regra ser definida.** Não há campo de teste no schema. Mesmo
    tratamento: `available: false`, "indisponível", nunca 0.
- **Objetivo de negócio:** o dono acompanha base e crescimento sem planilha.
- **Fluxos alternativos:** período fora de {7,30,90} → 400; sem clientes → zeros reais nas métricas disponíveis.
- **Impacto na API:** `GET admin/customers/metrics` e `GET admin/customers` (lista com busca e filtros).
- **Impacto no banco:** nenhum de schema; índices só se a medição pedir (migration nova).
- **Evidência:** `schema.prisma` (`User.isActive`, `User.createdAt`, `Subscription.status`, `expiresAt`);
  `admin-customers.service.ts:75-172`. Contradição: o código já calcula as métricas, mas o dono ainda não confirmou
  as definições.
- **Cenários de teste:** spec `admin-operations`, requisito "Métricas de clientes".

### BR-ADM-002 — Métricas de clientes só ADMIN e auditadas

- **Domínio:** Admin · **Tipo:** técnica (segurança/LGPD) · **Status:** contraditória · **Prioridade:** P0
- **Descrição (a confirmar pelo dono):** só `ADMIN` consulta; cada consulta grava `AuditLog`. Lista paginada com
  `limit` máximo 50. Agregação no banco; cache curto só de agregados, nunca da lista nem de dado pessoal.
- **Evidência:** padrão de `RolesGuard` (BR-USER-001); `admin-customers.controller.ts:18-43` (ADMIN, auditoria).
  Contradição: implementado, mas ainda a confirmar pelo dono.

### BR-ADM-003 — Análise de um cliente

- **Domínio:** Admin · **Tipo:** produto/segurança (LGPD) · **Status:** implementada (pedido do Odilon em 2026-12-19; a confirmar pelo dono) · **Prioridade:** P1
- **Descrição:** `GET admin/customers/:id/analysis?period=7|30|90` (só `ADMIN`, mesmo throttle do módulo) devolve, de um
  cliente (`role = USER`): situação da conta, cadastro, último login (`AuditLog` LOGIN/NEW_DEVICE_LOGIN), e-mail
  confirmado, 2FA ligado; plano (tier, status, vencimento, se é o teste grátis da BR-PAY-022, se vale agora); e uso em
  contagens: links de afiliado (no período e no total), cliques nos links no período, publicações no período (enviadas,
  com falha) e agendadas, campanhas (ativas e total), canais conectados ativos, IA no período (textos, mensagens do chat,
  sugestões do Canvas), artes do Canvas e chamados (abertos e total).
- **Restrições:** só contagens e estados, **nunca conteúdo** (mensagens, textos gerados, URLs, IPs). Staff ou id
  inexistente = 404 `CUSTOMER_NOT_FOUND`; id inválido = 400 (pipe compartilhado). Cada consulta grava `AuditLog`
  `CUSTOMER_ANALYSIS_VIEWED` com o id do cliente e o período (nunca nome ou e-mail). Sem cache: é dado de uma pessoa.
- **Tela:** botão "Analisar" em cada cliente de `/admin/clientes`, que abre `/admin/clientes/:id`.
- **Evidência:** `admin-customers.service.ts` (`analyze`), `admin-customers.controller.ts` (`analysis`);
  `components/admin-customers/customer-analysis.tsx`.
- **Testes:** `admin-customers.spec.ts` (`analyze`), `customer-analysis.test.tsx`, `admin-customers.test.tsx`.

### Dúvidas para decisão do dono

1. "Cancelados": qual evento conta (fim do período sem renovar, pedido de cancelamento, `CANCELED`)? Depende de #102.
2. "Conversão teste→pago": existe período de teste no produto? Qual campo ou evento o marca?
3. "Ativo" é conta habilitada (`isActive`) ou uso recente (login/ação no período)?
4. `SUPPORT`/`ANALYST` podem ver contagens agregadas (sem valor monetário) ou só `ADMIN`?
