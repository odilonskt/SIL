-- Saldo revogado por estorno/disputa, guardado para a disputa ganha restaurar só ele (#557). Expand-only: coluna com
-- padrão 0, nenhuma linha existente muda de comportamento.

-- AlterTable
ALTER TABLE "PublicationPackCredit" ADD COLUMN "revokedQuantity" INTEGER NOT NULL DEFAULT 0;
