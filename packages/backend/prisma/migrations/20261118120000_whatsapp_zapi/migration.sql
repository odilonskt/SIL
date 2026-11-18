-- WhatsApp em grupos pela Z-API: plataforma nova, teto diário por plano e aceite do termo de risco.
ALTER TYPE "SocialPlatform" ADD VALUE 'WHATSAPP_ZAPI';

ALTER TABLE "Plan" ADD COLUMN "maxZapiSendsPerDay" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "ZapiConsent" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "termsVersion" INTEGER NOT NULL,
    "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ZapiConsent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "ZapiConsent_userId_key" ON "ZapiConsent"("userId");

ALTER TABLE "ZapiConsent" ADD CONSTRAINT "ZapiConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
