-- CRM conectado a Instagram, Messenger y formularios de anuncios de Meta (4 de diciembre de 2026). Los contactos de
-- WhatsApp quedan como están (canal WHATSAPP por defecto); se agregan la página conectada, los permisos de Meta en
-- espera de elegir página y los formularios ya recibidos. Las gestiones se validan en src/lib/crmRules.js: se retira
-- la lista fija de tipos que algunas instalaciones antiguas tenían en la base, para admitir «Mensaje por Instagram o
-- Messenger».
ALTER TABLE "CrmActivity" DROP CONSTRAINT IF EXISTS "CrmActivity_type_check";

-- AlterTable
ALTER TABLE "CrmWhatsAppContact" ADD COLUMN     "accountId" TEXT,
ADD COLUMN     "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
ADD COLUMN     "username" TEXT;

-- CreateTable
CREATE TABLE "CrmMetaChannel" (
    "id" TEXT NOT NULL,
    "pageId" TEXT NOT NULL,
    "pageName" TEXT NOT NULL,
    "instagramId" TEXT,
    "instagramUsername" TEXT,
    "encryptedToken" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "connectedById" TEXT,
    "connectedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "subscribedFields" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "lastError" TEXT,
    "lastEventAt" TIMESTAMPTZ,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmMetaChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMetaAuthorization" (
    "id" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "sealedGrant" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ NOT NULL,

    CONSTRAINT "CrmMetaAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmMetaLeadgen" (
    "leadgenId" TEXT NOT NULL,
    "leadId" TEXT,
    "pageId" TEXT,
    "formId" TEXT,
    "adId" TEXT,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmMetaLeadgen_pkey" PRIMARY KEY ("leadgenId")
);

-- CreateIndex
CREATE UNIQUE INDEX "CrmMetaChannel_pageId_key" ON "CrmMetaChannel"("pageId");

-- CreateIndex
CREATE INDEX "CrmMetaChannel_instagram_idx" ON "CrmMetaChannel"("instagramId");

-- CreateIndex
CREATE INDEX "CrmMetaAuthorization_expiresAt_idx" ON "CrmMetaAuthorization"("expiresAt");

