-- Remove o índice simples que (userId, createdAt) passou a cobrir. Um comando só e CONCURRENTLY (ver a migration anterior).
DROP INDEX CONCURRENTLY IF EXISTS "SalesPost_userId_idx";
