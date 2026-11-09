-- Feed público por status de alvo. Um comando só e CONCURRENTLY (ver 20261107150000_perf_indexes).
CREATE INDEX CONCURRENTLY IF NOT EXISTS "SalesPostTarget_status_idx" ON "SalesPostTarget"("status");
