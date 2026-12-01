-- Historico de envio sobrevive a remocao da conexao (#70)
ALTER TABLE "SalesPostTarget" ADD COLUMN "platform" "SocialPlatform";
ALTER TABLE "SalesPostTarget" ALTER COLUMN "connectionId" DROP NOT NULL;
ALTER TABLE "SalesPostTarget" DROP CONSTRAINT "SalesPostTarget_connectionId_fkey";
ALTER TABLE "SalesPostTarget" ADD CONSTRAINT "SalesPostTarget_connectionId_fkey"
  FOREIGN KEY ("connectionId") REFERENCES "SocialConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;
