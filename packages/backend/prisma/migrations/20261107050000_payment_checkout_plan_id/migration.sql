-- Expand only: coluna opcional, sem backfill e sem FK. Guarda o plano escolhido no checkout
-- para o webhook exigir que o Payment PENDING bata com o plano do external_reference.
-- Pagamentos antigos ficam com NULL (nunca são "casados" por este campo).
-- AlterTable
ALTER TABLE "Payment" ADD COLUMN     "planId" TEXT;
