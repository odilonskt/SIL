-- Teto de bots (conexões de canal) por plano (BR-CHAN-005). Expand-only: coluna nula = ilimitado, então nenhum plano
-- existente muda de comportamento até o seed (ou o admin) preencher o valor. Sem backfill aqui.

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN "maxConnections" INTEGER;
