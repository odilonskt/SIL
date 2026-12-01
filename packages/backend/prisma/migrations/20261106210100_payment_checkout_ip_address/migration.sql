-- Expand only: coluna opcional, sem backfill (pagamentos antigos não têm IP de checkout).
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "ipAddress" TEXT;
