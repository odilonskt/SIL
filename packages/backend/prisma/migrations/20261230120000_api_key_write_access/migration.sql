-- Aditiva: chaves existentes continuam só de leitura (NONE).
CREATE TYPE "ApiKeyWriteAccess" AS ENUM ('NONE', 'DRAFT', 'PUBLISH');

ALTER TABLE "ApiKey" ADD COLUMN "writeAccess" "ApiKeyWriteAccess" NOT NULL DEFAULT 'NONE';

ALTER TABLE "SalesPost" ADD COLUMN "apiKeyId" TEXT;
