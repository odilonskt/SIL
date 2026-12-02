-- Quando o preco do produto foi conferido (#479). Expand-only; nulo = desconhecido, sem backfill de proposito.
ALTER TABLE "Product" ADD COLUMN "priceCheckedAt" TIMESTAMP(3);
