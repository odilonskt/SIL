-- WhatsApp em envio assistido (#176). Expand-only: dois valores novos de enum, nenhum dado novo.
-- ALTER TYPE ... ADD VALUE não pode ser usado na mesma transação que o cria: este arquivo só adiciona os valores e
-- nada os usa aqui. Planos existentes não ganham backfill: Plan.enabledPlatforms continua como está e o
-- PlanAccessService libera WHATSAPP_ASSISTED junto com WHATSAPP.

-- AlterEnum
ALTER TYPE "SocialPlatform" ADD VALUE 'WHATSAPP_ASSISTED';

-- AlterEnum
ALTER TYPE "SalesPostStatus" ADD VALUE 'ASSISTED';
