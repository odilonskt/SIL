-- Listagem admin de tickets. Um comando só e CONCURRENTLY (ver 20261107150000_perf_indexes).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "SupportTicket_status_createdAt_idx" ON "SupportTicket"("status", "createdAt");
