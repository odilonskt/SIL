-- #125: janela de repetição por campanha. Expand-only: coluna com default constante (Postgres 11+ não reescreve a tabela).
-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN "repeatCooldownHours" INTEGER NOT NULL DEFAULT 24;
