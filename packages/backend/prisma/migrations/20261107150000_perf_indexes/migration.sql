-- Índices de performance (#393): cota mensal/listagem de posts por usuário, feed público
-- por status de alvo, limpeza de sessões expiradas e listagem admin de tickets.

-- SalesPost: (userId, createdAt) cobre o filtro só por userId (prefixo), então o índice simples sai.
DROP INDEX "SalesPost_userId_idx";
CREATE INDEX "SalesPost_userId_createdAt_idx" ON "SalesPost"("userId", "createdAt");

CREATE INDEX "SalesPostTarget_status_idx" ON "SalesPostTarget"("status");

CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

CREATE INDEX "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status", "createdAt");
