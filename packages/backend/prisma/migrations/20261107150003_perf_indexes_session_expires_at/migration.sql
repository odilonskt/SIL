-- Limpeza de sessões expiradas. Um comando só e CONCURRENTLY (ver 20261107150000_perf_indexes).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "Session_expiresAt_idx" ON "Session"("expiresAt");
