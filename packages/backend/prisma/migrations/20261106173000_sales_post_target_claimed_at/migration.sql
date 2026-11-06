-- AlterTable
-- Claim atômico por alvo do dispatch (#67): coluna nullable, aditiva, sem
-- backfill e sem lock de tabela (ADD COLUMN nullable é metadata-only no
-- Postgres moderno). Ver design.md da change
-- harden-automation-dispatch-claim-and-safety.
ALTER TABLE "SalesPostTarget" ADD COLUMN "claimedAt" TIMESTAMP(3);
