-- AlterTable
-- Claim atômico por alvo do dispatch (#67): coluna nullable, aditiva, sem backfill e sem lock de tabela
-- (ADD COLUMN nullable sem default é só metadado no Postgres).
ALTER TABLE "SalesPostTarget" ADD COLUMN "claimedAt" TIMESTAMP(3);
