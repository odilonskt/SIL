-- Plan.enabledPlatforms (#307, Fase 2): plataformas liberadas por plano.
-- Expand-only: coluna nova com default constante (todas as plataformas), que o Postgres aplica às linhas existentes.
-- Nenhum plano passa a restringir canal por esta migration.

-- AlterTable
ALTER TABLE "Plan" ADD COLUMN     "enabledPlatforms" "SocialPlatform"[] DEFAULT ARRAY['TELEGRAM', 'DISCORD', 'WHATSAPP', 'INSTAGRAM', 'SAAS_FEED', 'X', 'TIKTOK_SHOP', 'POSTIZ', 'WECHAT', 'WEIBO', 'VK', 'LINE', 'NOTION']::"SocialPlatform"[];

