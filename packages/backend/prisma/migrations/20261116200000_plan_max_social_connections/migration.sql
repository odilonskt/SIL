-- Limite de grupos/canais conectados por plano (nulo = ilimitado).
ALTER TABLE "Plan" ADD COLUMN "maxSocialConnections" INTEGER;
