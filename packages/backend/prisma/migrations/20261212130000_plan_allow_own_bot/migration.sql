-- Bot próprio por plano (bots-da-plataforma-e-verificacao-de-usuario, BR-CHAN-020): coluna nova, padrão false, sem backfill.
ALTER TABLE "Plan" ADD COLUMN "allowOwnBot" BOOLEAN NOT NULL DEFAULT false;
