-- CreateEnum
CREATE TYPE "ContentStrategy" AS ENUM ('TEMPLATE', 'AI');

-- AlterTable
ALTER TABLE "AiGeneration" ADD COLUMN     "channel" "SocialPlatform",
ADD COLUMN     "inputTokens" INTEGER,
ADD COLUMN     "outputTokens" INTEGER,
ADD COLUMN     "result" TEXT;

-- AlterTable
ALTER TABLE "Campaign" ADD COLUMN     "aiAutoPublishOptIn" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "aiLocale" TEXT,
ADD COLUMN     "aiTone" TEXT,
ADD COLUMN     "contentStrategy" "ContentStrategy" NOT NULL DEFAULT 'TEMPLATE';
