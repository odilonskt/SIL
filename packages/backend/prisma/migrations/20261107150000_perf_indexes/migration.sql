-- Índices de performance (#393), um por migration e com CONCURRENTLY: `CREATE INDEX` comum toma lock SHARE e
-- bloqueia INSERT/UPDATE da tabela durante a construção (Session = login, SalesPost = publicação). CONCURRENTLY não
-- roda dentro de transação, então cada arquivo tem UM comando só (o Prisma envia o arquivo inteiro de uma vez).
--
-- SalesPost: (userId, createdAt) cobre o filtro só por userId (prefixo), então o índice simples sai, mas só depois
-- (migration seguinte) de o novo existir.
CREATE INDEX CONCURRENTLY IF NOT EXISTS "SalesPost_userId_createdAt_idx" ON "SalesPost"("userId", "createdAt");
