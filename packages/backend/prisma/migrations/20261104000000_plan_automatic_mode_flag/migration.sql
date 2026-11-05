-- Expand only: coluna com default constante; backfill liga a automação onde já havia apiEnabled (idempotente).
-- AlterTable
ALTER TABLE "Plan" ADD COLUMN "automaticModeEnabled" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Plan" SET "automaticModeEnabled" = true WHERE "apiEnabled" = true;
