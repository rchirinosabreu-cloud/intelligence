-- Prisma schema engine c2990dca591cba766e3b7ef5d9e8a84796e47ab7, diff from empty.
-- The runner selects public before executing these statements.
-- CreateSchema
CREATE EXTENSION IF NOT EXISTS vector WITH SCHEMA public;

-- CreateEnum
CREATE TYPE "SystemRole" AS ENUM ('ADMIN', 'PROJECT_MANAGER', 'EDITOR', 'VIEWER');

-- CreateEnum
CREATE TYPE "FinancialAccessRole" AS ENUM ('NONE', 'VIEWER', 'EDITOR', 'APPROVER', 'ADMIN');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('URGENTE', 'ALTA', 'NORMAL');

-- CreateEnum
CREATE TYPE "ClientStatus" AS ENUM ('PROPUESTA_ENVIADA', 'CONTRATO_PENDIENTE', 'RECOPILANDO_ACCESOS', 'ACTIVO', 'ALERTA_RENOVACION', 'CERRADO');

-- CreateEnum
CREATE TYPE "BoardItemType" AS ENUM ('image', 'link', 'text');

-- CreateEnum
CREATE TYPE "AttachmentCategory" AS ENUM ('REFERENCIA', 'INSUMO');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('PENDIENTE', 'EN_CURSO', 'REALIZADA', 'DEVUELTA');

-- CreateEnum
CREATE TYPE "ContentPlanStatus" AS ENUM ('PLANIFICACION', 'EN_APROBACION', 'ACTIVO', 'FINALIZADO');

-- CreateEnum
CREATE TYPE "ContentItemStatus" AS ENUM ('BORRADOR', 'EN_REVISION', 'APROBADO', 'PUBLICADO', 'REALIZADO', 'PROGRAMADO', 'EN_PRODUCCION', 'DEVUELTO');

-- CreateEnum
CREATE TYPE "FeedbackType" AS ENUM ('ESCRITO', 'UNO_A_UNO');

-- CreateEnum
CREATE TYPE "EmisorType" AS ENUM ('BRAIN_STUDIO', 'FRANCISCO_VILLA');

-- CreateEnum
CREATE TYPE "CurrencyType" AS ENUM ('COP', 'USD');

-- CreateEnum
CREATE TYPE "QuotationStatus" AS ENUM ('BORRADOR', 'ACTIVA', 'APROBADA', 'REEMPLAZADA');

-- CreateEnum
CREATE TYPE "QuotationDiscountType" AS ENUM ('PERCENTAGE', 'FIXED');

-- CreateEnum
CREATE TYPE "ServiceCategory" AS ENUM ('BRANDING', 'DISENO', 'COMUNICACION_CORPORATIVA', 'PRODUCCION_AUDIOVISUAL', 'MARKETING', 'ADS', 'EDITORIAL', 'WEB', 'DESARROLLO', 'MERCHANDISING_IMPRESION');

-- CreateEnum
CREATE TYPE "FinancialCategory" AS ENUM ('MEMBRESIA', 'SERVICIO', 'PAUTA', 'NOMINA', 'LOGISTICA', 'ADMINISTRATIVO', 'TAX', 'FINANCIAL', 'OPERATIVO', 'DONACION', 'SIEMBRA', 'PRESTAMO');

-- CreateEnum
CREATE TYPE "FinancialType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateEnum
CREATE TYPE "FinancialScenario" AS ENUM ('ACTUAL', 'FORECAST', 'BUDGET');

-- CreateEnum
CREATE TYPE "FinancialRecordStatus" AS ENUM ('DRAFT', 'POSTED', 'VOIDED');

-- CreateEnum
CREATE TYPE "FinancialRecordOrigin" AS ENUM ('MANUAL', 'IMPORT', 'SYSTEM');

-- CreateEnum
CREATE TYPE "FinancialAccountType" AS ENUM ('BANK', 'CASH', 'OTHER');

-- CreateEnum
CREATE TYPE "FinancialPeriodStatus" AS ENUM ('OPEN', 'CLOSED');

-- CreateEnum
CREATE TYPE "FinancialAuditAction" AS ENUM ('CREATE', 'UPDATE', 'POST', 'VOID', 'CLOSE', 'REOPEN', 'IMPORT', 'PAYMENT', 'DELETE');

-- CreateEnum
CREATE TYPE "FinancialSection" AS ENUM ('REVENUE', 'ADMIN_COST', 'OPERATING_EXPENSE', 'INVESTMENT', 'FINANCING', 'RECEIVABLE', 'PAYROLL', 'OTHER');

-- CreateEnum
CREATE TYPE "FinancialImportStatus" AS ENUM ('PREVIEW', 'IMPORTED', 'REPLACED', 'FAILED');

-- CreateEnum
CREATE TYPE "FinancialAccountHolderType" AS ENUM ('COMPANY', 'PERSON');

-- CreateEnum
CREATE TYPE "BankTransactionStatus" AS ENUM ('UNMATCHED', 'PROPOSED', 'PARTIAL', 'MATCHED', 'IGNORED');

-- CreateEnum
CREATE TYPE "BankMatchStatus" AS ENUM ('PROPOSED', 'APPROVED', 'REJECTED');

-- CreateEnum
CREATE TYPE "PayrollTransactionStatus" AS ENUM ('DRAFT', 'APPROVED', 'PAID');

-- CreateEnum
CREATE TYPE "AdjustmentType" AS ENUM ('BONUS', 'COMMISSION', 'DEDUCTION', 'NOVELTY');

-- CreateEnum
CREATE TYPE "ReceivableStatus" AS ENUM ('DEBE', 'PAGADO', 'PROMESADO', 'SALDADO');

-- CreateEnum
CREATE TYPE "MetricPeriodKind" AS ENUM ('MONTHLY', 'QUARTERLY');

-- CreateEnum
CREATE TYPE "MetricReportStatus" AS ENUM ('DRAFT', 'REVIEW', 'PUBLISHED');

-- CreateEnum
CREATE TYPE "MetricSourcePlatform" AS ENUM ('META_ADS', 'ORGANIC_RRSS');

-- CreateTable
CREATE TABLE "AiGovernanceSystem" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceSystem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiGovernanceRisk" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "systemId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceRisk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiGovernanceAuthorization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "systemId" TEXT NOT NULL,
    "riskId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiGovernanceIncident" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "clientId" TEXT,
    "notificationDueAt" TIMESTAMPTZ(6) NOT NULL,
    "data" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceIncident_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiGovernanceClientPolicy" (
    "clientId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceClientPolicy_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "AiGovernanceEvent" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiGovernanceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceHealthCheck" (
    "id" TEXT NOT NULL,
    "serviceId" TEXT NOT NULL,
    "checkedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL,
    "critical" BOOLEAN NOT NULL DEFAULT false,
    "latencyMs" INTEGER,
    "message" TEXT,
    "errorCode" TEXT,

    CONSTRAINT "ServiceHealthCheck_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiUsageEvent" (
    "id" TEXT NOT NULL,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actorId" TEXT,
    "clientId" TEXT,
    "provider" TEXT NOT NULL,
    "model" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "flow" TEXT NOT NULL,
    "route" TEXT,
    "outcome" TEXT NOT NULL,
    "statusCode" INTEGER,
    "durationMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,
    "errorCode" TEXT,

    CONSTRAINT "AiUsageEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DataSubjectRequest" (
    "id" TEXT NOT NULL,
    "consecutive" SERIAL NOT NULL,
    "type" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "requesterName" TEXT NOT NULL,
    "requesterDocument" TEXT,
    "contactEmail" TEXT,
    "contactPhone" TEXT,
    "description" TEXT NOT NULL,
    "receivedOn" TEXT NOT NULL,
    "extendedOn" TEXT,
    "extensionReason" TEXT,
    "incompleteRequestedOn" TEXT,
    "completedOn" TEXT,
    "legendAddedOn" TEXT,
    "respondedOn" TEXT,
    "responseSummary" TEXT,
    "responseEvidence" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DataSubjectRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password" TEXT NOT NULL,
    "role" "SystemRole" NOT NULL DEFAULT 'VIEWER',
    "modulePermissions" JSONB DEFAULT '{"dashboard": true, "manager": false, "gestion": false, "actividad": false, "reportes": false, "inspiracion": false, "parrillas": false, "minutas": false, "cotizaciones": false, "financiero": false, "radar": false, "clientes": false, "equipo": false, "crm": false}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "bio" TEXT,
    "hasFinancialAccess" BOOLEAN NOT NULL DEFAULT false,
    "financialRole" "FinancialAccessRole" NOT NULL DEFAULT 'NONE',
    "mustChangePassword" BOOLEAN NOT NULL DEFAULT false,
    "passwordChangedAt" TIMESTAMP(3),
    "sessionVersion" INTEGER NOT NULL DEFAULT 0,
    "mfaSecret" TEXT,
    "mfaPendingSecret" TEXT,
    "mfaEnabledAt" TIMESTAMP(3),
    "mfaLastUsedStep" INTEGER,
    "mfaRecoveryCodes" JSONB,
    "mfaFailedAttempts" INTEGER NOT NULL DEFAULT 0,
    "mfaLockedUntil" TIMESTAMP(3),
    "notificationPreferences" JSONB,
    "onboardingEligible" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserGuideProgress" (
    "userId" TEXT NOT NULL,
    "guideId" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" TEXT NOT NULL,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UserGuideProgress_pkey" PRIMARY KEY ("userId","guideId","version")
);

-- CreateTable
CREATE TABLE "RecognitionAward" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "ruleVersion" INTEGER NOT NULL DEFAULT 1,
    "recipientId" TEXT NOT NULL,
    "taskId" TEXT,
    "planId" TEXT,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "dayKey" TEXT NOT NULL,
    "weekKey" TEXT NOT NULL,
    "evidence" JSONB NOT NULL,
    "seenAt" TIMESTAMPTZ,
    "leaseToken" TEXT,
    "leaseUntil" TIMESTAMPTZ,

    CONSTRAINT "RecognitionAward_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecognitionTaskState" (
    "taskId" TEXT NOT NULL,
    "originalDueDate" TIMESTAMPTZ,
    "firstCompletedAt" TIMESTAMPTZ,
    "recipientId" TEXT,
    "dayKey" TEXT,
    "weekKey" TEXT,

    CONSTRAINT "RecognitionTaskState_pkey" PRIMARY KEY ("taskId")
);

-- CreateTable
CREATE TABLE "RecognitionDebtState" (
    "userId" TEXT NOT NULL,
    "taskIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "blocked" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RecognitionDebtState_pkey" PRIMARY KEY ("userId")
);

-- CreateTable
CREATE TABLE "RecognitionPlanState" (
    "planId" TEXT NOT NULL,
    "approvedIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "awarded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "RecognitionPlanState_pkey" PRIMARY KEY ("planId")
);

-- CreateTable
CREATE TABLE "MeetingMinute" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'FIREFLIES',
    "externalId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "meetingAt" TIMESTAMP(3) NOT NULL,
    "durationSeconds" INTEGER,
    "organizerEmail" TEXT,
    "participants" JSONB,
    "transcriptText" TEXT NOT NULL,
    "sourceSummary" JSONB,
    "executiveSummary" TEXT,
    "analysis" JSONB,
    "actionItems" JSONB,
    "observerSignals" JSONB,
    "status" TEXT NOT NULL DEFAULT 'DISCOVERED',
    "errorMessage" TEXT,
    "errorCode" TEXT,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "aiModel" TEXT,
    "aiRequestId" TEXT,
    "storageProvider" TEXT NOT NULL DEFAULT 'RAILWAY',
    "transcriptStorageKey" TEXT,
    "minuteStorageKey" TEXT,
    "summaryPdfStorageKey" TEXT,
    "analysisPdfStorageKey" TEXT,
    "processedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MeetingMinute_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveFolder" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subtitle" TEXT,
    "parentId" TEXT,
    "createdById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveFolder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DriveFolderProtection" (
    "folderId" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "revision" TEXT NOT NULL,

    CONSTRAINT "DriveFolderProtection_pkey" PRIMARY KEY ("folderId")
);

-- CreateTable
CREATE TABLE "DriveFolderUnlock" (
    "folderId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionHash" TEXT NOT NULL,
    "revision" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DriveFolderUnlock_pkey" PRIMARY KEY ("folderId","userId","sessionHash")
);

-- CreateTable
CREATE TABLE "DriveFile" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "subtitle" TEXT,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "storageProvider" TEXT NOT NULL DEFAULT 'RAILWAY',
    "storageKey" TEXT NOT NULL,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "source" TEXT NOT NULL DEFAULT 'UPLOAD',
    "category" TEXT NOT NULL DEFAULT 'GENERAL',
    "metadata" JSONB,
    "folderId" TEXT,
    "uploadedById" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DriveFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PasswordResetCode" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "codeHash" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "usedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PasswordResetCode_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UserNote" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "UserNote_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "isRead" BOOLEAN NOT NULL DEFAULT false,
    "readAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "relatedId" TEXT,
    "type" TEXT,
    "resourceId" TEXT,
    "url" TEXT,
    "taskId" TEXT,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ImportantNotice" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "url" TEXT,
    "notificationId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "snoozedUntil" TIMESTAMPTZ,
    "decidedAt" TIMESTAMPTZ,
    "resolvedAt" TIMESTAMPTZ,
    "resolution" TEXT,

    CONSTRAINT "ImportantNotice_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PushSubscription" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "userAgent" TEXT,
    "deviceLabel" TEXT,
    "preferences" JSONB DEFAULT '{"tasks": true, "mentions": true, "announcements": true}',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastUsedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PushSubscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationalTraceEvent" (
    "id" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "actorId" TEXT,
    "subjectUserId" TEXT,
    "taskId" TEXT,
    "metadata" JSONB,
    "occurredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperationalTraceEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GeneralChatMessage" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "channelId" TEXT NOT NULL DEFAULT 'general',
    "contentFormat" TEXT NOT NULL DEFAULT 'TEXT',
    "searchText" TEXT NOT NULL DEFAULT '',
    "version" INTEGER NOT NULL DEFAULT 1,
    "sentSeq" BIGINT NOT NULL DEFAULT 0,
    "editedAt" TIMESTAMPTZ,
    "deletedAt" TIMESTAMPTZ,
    "replyToId" TEXT,
    "forwarded" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "GeneralChatMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChatChannel" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "version" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChatChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChatMember" (
    "channelId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "readSeq" BIGINT NOT NULL DEFAULT 0,
    "muted" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "TeamChatMember_pkey" PRIMARY KEY ("channelId","userId")
);

-- CreateTable
CREATE TABLE "TeamChatUpload" (
    "id" TEXT NOT NULL,
    "ownerId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "mimeType" TEXT NOT NULL,
    "state" TEXT NOT NULL DEFAULT 'READY',
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChatUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TeamChatAttachment" (
    "messageId" TEXT NOT NULL,
    "uploadId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,

    CONSTRAINT "TeamChatAttachment_pkey" PRIMARY KEY ("messageId","uploadId")
);

-- CreateTable
CREATE TABLE "TeamChatReaction" (
    "messageId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,

    CONSTRAINT "TeamChatReaction_pkey" PRIMARY KEY ("messageId","userId","emoji")
);

-- CreateTable
CREATE TABLE "TeamChatEvent" (
    "seq" BIGSERIAL NOT NULL,
    "channelId" TEXT NOT NULL,
    "messageId" TEXT,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChatEvent_pkey" PRIMARY KEY ("seq")
);

-- CreateTable
CREATE TABLE "TeamChatRequest" (
    "actorId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TeamChatRequest_pkey" PRIMARY KEY ("actorId","requestId")
);

-- CreateTable
CREATE TABLE "TeamChatPushDelivery" (
    "notificationId" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" TIMESTAMPTZ,

    CONSTRAINT "TeamChatPushDelivery_pkey" PRIMARY KEY ("notificationId")
);

-- CreateTable
CREATE TABLE "Client" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "legalName" TEXT,
    "documentType" TEXT,
    "documentNumber" TEXT,
    "contactName" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "address" TEXT,
    "city" TEXT,
    "country" TEXT,
    "status" "ClientStatus" NOT NULL DEFAULT 'ACTIVO',
    "monthlyFee" DECIMAL(65,30),
    "isArchived" BOOLEAN NOT NULL DEFAULT false,
    "logoUrl" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "aiInstructions" TEXT,
    "adAccountId" TEXT,
    "facebookPageId" TEXT,
    "instagramBusinessId" TEXT,
    "responsibleId" TEXT,
    "description" TEXT,
    "instagramUrl" TEXT,
    "agency" TEXT,
    "complexity" TEXT,
    "projectManagerId" TEXT,
    "externalPlanUrl" TEXT,

    CONSTRAINT "Client_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientContract" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "serviceType" TEXT NOT NULL DEFAULT 'PARRILLA',
    "status" TEXT NOT NULL DEFAULT 'ACTIVO',
    "startDate" TEXT NOT NULL,
    "endDate" TEXT,
    "standBySince" TEXT,
    "cutDay" INTEGER NOT NULL DEFAULT 1,
    "deliverables" JSONB NOT NULL DEFAULT '[]',
    "scopeDetails" JSONB,
    "adBudgets" JSONB NOT NULL DEFAULT '[]',
    "renewalDecision" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "renewalDecisionAt" TIMESTAMPTZ(3),
    "renewalDecisionById" TEXT,
    "renewalDecisionByName" TEXT,
    "renewalDecisionNote" TEXT,
    "storiesPerWeek" INTEGER NOT NULL DEFAULT 0,
    "productionDays" INTEGER NOT NULL DEFAULT 0,
    "monthlyReport" BOOLEAN NOT NULL DEFAULT false,
    "notes" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientContractDecision" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "decision" TEXT NOT NULL,
    "previousDecision" TEXT NOT NULL,
    "endDate" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientContractDecision_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientMonthlyReport" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "deliveredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'ENVIADO',
    "link" TEXT,
    "note" TEXT,
    "updatedAt" TIMESTAMPTZ(3),
    "updatedById" TEXT,

    CONSTRAINT "ClientMonthlyReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientWorkAuthorization" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "until" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "authorizedById" TEXT,
    "authorizedByName" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientWorkAuthorization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductionDay" (
    "id" TEXT NOT NULL,
    "eventId" TEXT,
    "taskId" TEXT,
    "autoStartedAt" TIMESTAMPTZ(3),
    "autoEndedAt" TIMESTAMPTZ(3),
    "location" TEXT,
    "scriptUrl" TEXT,
    "responsibleName" TEXT,
    "scheduleText" TEXT,
    "importKey" TEXT,
    "clientId" TEXT,
    "date" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "evidenceUrl" TEXT,
    "evidenceNote" TEXT,
    "evidenceAt" TIMESTAMPTZ(3),
    "evidenceById" TEXT,
    "evidenceByName" TEXT,
    "linkedById" TEXT,
    "linkedByName" TEXT,
    "remindedAt" TIMESTAMPTZ(3),
    "reminders" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductionDay_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientSuspension" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "fromCycle" TEXT NOT NULL,
    "suspendedOn" TEXT NOT NULL,
    "authorizedBy" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "evidence" JSONB NOT NULL DEFAULT '{}',
    "createdById" TEXT,
    "createdByName" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "liftedAt" TIMESTAMPTZ(3),
    "liftedById" TEXT,
    "liftedByName" TEXT,
    "liftKind" TEXT,
    "liftReason" TEXT,

    CONSTRAINT "ClientSuspension_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExternalPlanSnapshot" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "tabName" TEXT,
    "pieces" JSONB NOT NULL DEFAULT '[]',
    "summary" JSONB NOT NULL DEFAULT '{}',
    "problem" TEXT,
    "readAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "okAt" TIMESTAMPTZ(3),
    "gid" TEXT,
    "comments" JSONB NOT NULL DEFAULT '[]',
    "commentsAt" TIMESTAMPTZ(3),
    "changes" JSONB NOT NULL DEFAULT '[]',
    "changedAt" TIMESTAMPTZ(3),
    "layout" JSONB,
    "edits" JSONB NOT NULL DEFAULT '[]',

    CONSTRAINT "ExternalPlanSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "UnbackedWorkAlert" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "monthKey" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "UnbackedWorkAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientMonthlyClose" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "closedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closedById" TEXT,
    "note" TEXT,
    "snapshot" JSONB NOT NULL DEFAULT '{}',

    CONSTRAINT "ClientMonthlyClose_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientObservation" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "sourceLabel" TEXT,
    "authorId" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientObservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientHealth" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "score" INTEGER NOT NULL,
    "contentStatus" TEXT NOT NULL,
    "reportStatus" TEXT NOT NULL,
    "isExternal" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientHealth_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Board" (
    "id" TEXT NOT NULL,
    "clientId" TEXT,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Board_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BoardItem" (
    "id" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "type" "BoardItemType" NOT NULL,
    "contentUrl" TEXT,
    "assetUrl" TEXT,
    "metadata" JSONB,
    "positionX" INTEGER NOT NULL DEFAULT 0,
    "positionY" INTEGER NOT NULL DEFAULT 0,
    "comment" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BoardItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentPlan" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "status" "ContentPlanStatus" NOT NULL DEFAULT 'PLANIFICACION',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),
    "autoCreatedForTransfer" BOOLEAN NOT NULL DEFAULT false,
    "ownerId" TEXT,
    "internalNotes" TEXT,
    "strategicObjectives" TEXT,
    "shareToken" TEXT,
    "briaReviewState" TEXT NOT NULL DEFAULT 'PENDING',
    "briaReviewRequestedAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "briaReviewStartedAt" TIMESTAMP(3),
    "briaReviewError" TEXT,
    "briaReviewLeaseToken" TEXT,
    "briaReviewAttempts" INTEGER NOT NULL DEFAULT 0,
    "briaReviewNextAttemptAt" TIMESTAMPTZ,
    "briaReviewCheckpoint" JSONB,
    "briaReviewDiagnostics" JSONB,

    CONSTRAINT "ContentPlan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItem" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "objective" TEXT NOT NULL,
    "format" TEXT NOT NULL,
    "copyText" TEXT NOT NULL,
    "captionText" TEXT NOT NULL,
    "publishDate" TIMESTAMP(3) NOT NULL,
    "mediaUrl" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "ContentItemStatus" NOT NULL DEFAULT 'BORRADOR',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "assetsLinks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "internalNotes" TEXT,
    "comments" TEXT,
    "finalAssetKey" TEXT,
    "finalAssetName" TEXT,
    "finalAssetMimeType" TEXT,
    "finalAssetSize" INTEGER,
    "finalAssetsRevision" INTEGER NOT NULL DEFAULT 0,
    "coverKey" TEXT,
    "coverName" TEXT,
    "coverMimeType" TEXT,
    "coverSize" INTEGER,
    "publishTime" TEXT,
    "socialPageIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "revisionRequestedAt" TIMESTAMP(3),
    "manualPublish" JSONB,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "ContentItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItemPeriodChange" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "actorId" TEXT,
    "fromPlanId" TEXT NOT NULL,
    "toPlanId" TEXT NOT NULL,
    "previousDate" TIMESTAMP(3) NOT NULL,
    "nextDate" TIMESTAMP(3) NOT NULL,
    "fromYear" INTEGER NOT NULL,
    "fromMonth" INTEGER NOT NULL,
    "toYear" INTEGER NOT NULL,
    "toMonth" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentItemPeriodChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentPlanReview" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "revisionHash" TEXT NOT NULL,
    "analysisHash" TEXT NOT NULL,
    "promptVersion" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "trigger" TEXT NOT NULL DEFAULT 'AUTOMATIC',
    "summary" TEXT,
    "verdict" TEXT,
    "score" INTEGER,
    "coverage" INTEGER,
    "scope" JSONB,
    "dimensions" JSONB,
    "findingsSnapshot" JSONB,
    "evidenceSnapshot" JSONB,
    "model" TEXT,
    "requestId" TEXT,
    "requestedById" TEXT,
    "errorMessage" TEXT,
    "usage" JSONB,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentPlanReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentPlanReviewFinding" (
    "id" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "itemId" TEXT,
    "lastReviewId" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "subjectHash" TEXT NOT NULL,
    "ruleKey" TEXT NOT NULL,
    "field" TEXT,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "recommendation" TEXT NOT NULL,
    "evidenceIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "actionReason" TEXT,
    "verification" JSONB,
    "lastVerifiedAt" TIMESTAMP(3),
    "lastActionById" TEXT,
    "lastActionAt" TIMESTAMP(3),
    "firstDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContentPlanReviewFinding_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItemDeliveryChange" (
    "id" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "files" JSONB NOT NULL,
    "previousFiles" JSONB NOT NULL,

    CONSTRAINT "ContentItemDeliveryChange_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItemDeliveryUpload" (
    "id" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "expectedRevision" INTEGER NOT NULL,
    "manifest" JSONB NOT NULL,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "state" TEXT NOT NULL DEFAULT 'PENDING',
    "committedRevision" INTEGER,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ContentItemDeliveryUpload_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentAssetDeletion" (
    "id" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "contentItemId" TEXT,
    "assetId" TEXT,
    "name" TEXT,
    "mimeType" TEXT,
    "size" INTEGER,

    CONSTRAINT "ContentAssetDeletion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentItemFinalAsset" (
    "id" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "storageKey" TEXT,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "name" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "externalUrl" TEXT,
    "externalProvider" TEXT,
    "externalFileId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContentItemFinalAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientSocialAccount" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "externalId" TEXT NOT NULL,
    "displayName" TEXT NOT NULL,
    "pageId" TEXT,
    "encryptedToken" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "connectedById" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastError" TEXT,
    "lastCheckedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientSocialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientAdAccount" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "adAccountId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT,
    "campaignFilter" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "connectedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientAdAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBudget" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "brand" TEXT,
    "platform" TEXT NOT NULL DEFAULT 'META',
    "kind" TEXT NOT NULL DEFAULT 'MENSUAL',
    "status" TEXT NOT NULL DEFAULT 'ACTIVA',
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "amount" DECIMAL(14,2) NOT NULL,
    "cutDay" INTEGER,
    "objective" TEXT,
    "payer" TEXT NOT NULL DEFAULT 'POR_DEFINIR',
    "responsibleId" TEXT,
    "startDate" TEXT,
    "endDate" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBudget_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBudgetCycle" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "cycleKey" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "spent" DECIMAL(14,2),
    "spentAsOf" TEXT,
    "carryOverManual" DECIMAL(14,2),
    "carryOverReason" TEXT,
    "carryOverById" TEXT,
    "closedAt" TIMESTAMPTZ(3),
    "closedById" TEXT,
    "spentSource" TEXT,
    "metaSpent" DECIMAL(14,2),
    "metaSpentAsOf" TEXT,
    "metaFetchedAt" TIMESTAMPTZ(3),
    "metaDetail" JSONB,
    "metaProblem" TEXT,
    "metaForecast" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdBudgetCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdSpendReading" (
    "id" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "readOn" TEXT NOT NULL,
    "spent" DECIMAL(14,2) NOT NULL,
    "isFinal" BOOLEAN NOT NULL DEFAULT false,
    "note" TEXT,
    "recordedById" TEXT,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdSpendReading_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdMetaAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "currency" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "fetchedAt" TIMESTAMPTZ(3),
    "problem" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdMetaAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdMetaCampaign" (
    "id" TEXT NOT NULL,
    "adAccountId" TEXT NOT NULL,
    "accountName" TEXT NOT NULL,
    "currency" TEXT,
    "name" TEXT NOT NULL,
    "spend30" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "seenAt" TIMESTAMPTZ(3),
    "budgetId" TEXT,
    "assignedById" TEXT,
    "assignedAt" TIMESTAMPTZ(3),
    "ignoredAt" TIMESTAMPTZ(3),
    "ignoredById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdMetaCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdCampaign" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "link" TEXT,
    "objective" TEXT,
    "status" TEXT NOT NULL DEFAULT 'POR_ACTIVAR',
    "startDate" TEXT,
    "endDate" TEXT,
    "planned" DECIMAL(14,2),
    "notes" TEXT,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AdCampaign_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBudgetEvent" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "clientId" TEXT,
    "action" TEXT NOT NULL,
    "summary" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdBudgetEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AdBudgetAlert" (
    "id" TEXT NOT NULL,
    "budgetId" TEXT NOT NULL,
    "cycleKey" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AdBudgetAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SocialPublication" (
    "id" TEXT NOT NULL,
    "contentItemId" TEXT NOT NULL,
    "socialAccountId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'SCHEDULED',
    "scheduledAt" TIMESTAMPTZ NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMPTZ,
    "leaseToken" TEXT,
    "leaseAt" TIMESTAMPTZ,
    "publishRequestedAt" TIMESTAMPTZ,
    "externalMediaId" TEXT,
    "permalink" TEXT,
    "error" TEXT,
    "diagnostics" JSONB,
    "options" JSONB,
    "requestedById" TEXT,
    "publishedAt" TIMESTAMP(3),
    "cancelledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SocialPublication_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Integration" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "encryptedToken" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Integration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientEditorialCriterion" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "sourcePlanId" TEXT,
    "sourceFindingId" TEXT,
    "requestId" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "text" VARCHAR(800) NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PROPOSED',
    "version" INTEGER NOT NULL DEFAULT 1,
    "history" JSONB NOT NULL,
    "scope" TEXT NOT NULL DEFAULT 'CLIENT',
    "provenance" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ClientEditorialCriterion_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientCriterionDiscovery" (
    "clientId" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "leaseToken" TEXT,
    "startedAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "checkpoint" JSONB,
    "result" JSONB,
    "seenKeys" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "error" TEXT,

    CONSTRAINT "ClientCriterionDiscovery_pkey" PRIMARY KEY ("clientId")
);

-- CreateTable
CREATE TABLE "TeamMember" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "areas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "email" TEXT,
    "avatarUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "userId" TEXT,
    "desktopX" INTEGER,
    "desktopY" INTEGER,
    "statusMessage" TEXT,
    "highlightedAction" TEXT,

    CONSTRAINT "TeamMember_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OperationalEvent" (
    "id" TEXT NOT NULL,
    "requestId" TEXT,
    "requestHash" TEXT,
    "title" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT,
    "startAt" TIMESTAMP(3) NOT NULL,
    "endAt" TIMESTAMP(3) NOT NULL,
    "isAllDay" BOOLEAN NOT NULL DEFAULT false,
    "captureWithFireflies" BOOLEAN NOT NULL DEFAULT false,
    "memberIds" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "recurrence" TEXT,
    "recurrenceEnd" TIMESTAMP(3),
    "googleRecurrence" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "meetingLink" TEXT,
    "source" TEXT NOT NULL DEFAULT 'BRAIN',
    "organizerEmail" TEXT,
    "attendeeEmails" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "attendeeResponses" JSONB,
    "googleConnectionId" TEXT,
    "googleCalendarId" TEXT,
    "googleEventId" TEXT,
    "googleICalUID" TEXT,
    "googleEtag" TEXT,
    "googleHtmlLink" TEXT,
    "googleMeetSpaceName" TEXT,
    "googleMeetAccessType" TEXT,
    "googleMeetOnlyBotSince" TIMESTAMP(3),
    "googleMeetEndedAt" TIMESTAMP(3),
    "googleSyncStatus" TEXT,
    "googleSyncError" TEXT,
    "googleSyncAttempts" INTEGER NOT NULL DEFAULT 0,
    "googleNextRetryAt" TIMESTAMP(3),
    "googleRecurringEventId" TEXT,
    "googleOriginalStartAt" TIMESTAMP(3),
    "googleTimeZone" TEXT,
    "googleCancelled" BOOLEAN NOT NULL DEFAULT false,
    "googleLastSyncedAt" TIMESTAMP(3),
    "googleUpdatedAt" TIMESTAMP(3),
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OperationalEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarConnection" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL DEFAULT 'primary',
    "encryptedTokens" TEXT NOT NULL,
    "scopes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "connectedById" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSyncedAt" TIMESTAMP(3),
    "syncToken" TEXT,
    "syncVersion" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarConnection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarEventLink" (
    "id" TEXT NOT NULL,
    "operationalEventId" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "calendarId" TEXT NOT NULL,
    "googleEventId" TEXT NOT NULL,
    "googleICalUID" TEXT,
    "googleEtag" TEXT,
    "isOrganizer" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarEventLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GoogleCalendarSyncChannel" (
    "id" TEXT NOT NULL,
    "connectionId" TEXT NOT NULL,
    "channelId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    "resourceUri" TEXT,
    "token" TEXT,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleCalendarSyncChannel_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeletedTaskLog" (
    "id" TEXT NOT NULL,
    "originalTaskId" TEXT NOT NULL,
    "taskTitle" TEXT NOT NULL,
    "clientId" TEXT,
    "deletedById" TEXT,
    "reason" TEXT NOT NULL,
    "deletedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeletedTaskLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "dueDate" TIMESTAMP(3),
    "focusDeadlineAt" TIMESTAMP(3),
    "focusSetById" TEXT,
    "focusOverdueNotifiedAt" TIMESTAMP(3),
    "assigneeId" TEXT,
    "comments" TEXT,
    "clientId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "completedAt" TIMESTAMP(3),
    "creatorId" TEXT,
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDIENTE',
    "sharedProgress" BOOLEAN NOT NULL DEFAULT false,
    "assigneeStatus" "TaskStatus",
    "assigneeCompletedAt" TIMESTAMPTZ(3),
    "assigneeReturnedAt" TIMESTAMPTZ(3),
    "assigneeReturnCount" INTEGER NOT NULL DEFAULT 0,
    "assigneeRevision" INTEGER NOT NULL DEFAULT 0,
    "assigneeBaselineWorkMs" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "rosterVersion" INTEGER NOT NULL DEFAULT 0,
    "isPriority" BOOLEAN NOT NULL DEFAULT false,
    "priority" "TaskPriority",
    "isSpecial" BOOLEAN NOT NULL DEFAULT false,
    "isPrivate" BOOLEAN NOT NULL DEFAULT false,
    "referenceUrl" TEXT,
    "specialType" TEXT,
    "contentItemId" TEXT,
    "aiCategory" TEXT,
    "aiComplexity" TEXT,
    "returnCount" INTEGER NOT NULL DEFAULT 0,
    "isReturned" BOOLEAN NOT NULL DEFAULT false,
    "returnedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "accumulatedWorkMs" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sortOrder" INTEGER DEFAULT 0,
    "deliverableRevision" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskCardOrder" (
    "taskId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL DEFAULT '',
    "status" "TaskStatus" NOT NULL,
    "sortOrder" INTEGER NOT NULL,
    "revision" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "TaskCardOrder_pkey" PRIMARY KEY ("taskId","memberId")
);

-- CreateTable
CREATE TABLE "TaskDeliverable" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" BIGINT NOT NULL,
    "position" INTEGER NOT NULL,
    "authorId" TEXT NOT NULL,
    "authorName" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskDeliverable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskDeliverableEvent" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "action" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "actorName" TEXT NOT NULL,
    "cycleId" TEXT,
    "files" JSONB NOT NULL,
    "previousFiles" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskDeliverableEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskDeliverableCleanup" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "storageArea" TEXT NOT NULL DEFAULT 'LEGACY',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastErrorCode" TEXT,
    "nextAttemptAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskDeliverableCleanup_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskWorkCycle" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'INITIAL',
    "reason" TEXT,
    "note" TEXT,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedById" TEXT,
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "closeReason" TEXT,

    CONSTRAINT "TaskWorkCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskWorkSession" (
    "isRework" BOOLEAN NOT NULL DEFAULT false,
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "cycleId" TEXT NOT NULL,
    "workerId" TEXT,
    "isCollaborator" BOOLEAN NOT NULL DEFAULT false,
    "startedById" TEXT,
    "endedById" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "endedAt" TIMESTAMP(3),
    "durationMs" DOUBLE PRECISION,
    "closeReason" TEXT,
    "isOverlapping" BOOLEAN NOT NULL DEFAULT false,
    "originalDurationMs" DOUBLE PRECISION,
    "correctedAt" TIMESTAMP(3),
    "correctedById" TEXT,
    "correctionReason" TEXT,

    CONSTRAINT "TaskWorkSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskAttachment" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT,
    "category" "AttachmentCategory" NOT NULL DEFAULT 'REFERENCIA',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "commentId" TEXT,
    "purgeState" TEXT NOT NULL DEFAULT 'ACTIVE',
    "purgedAt" TIMESTAMP(3),

    CONSTRAINT "TaskAttachment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskCollaborator" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "memberId" TEXT NOT NULL,
    "addedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "TaskStatus",
    "completedAt" TIMESTAMPTZ(3),
    "returnedAt" TIMESTAMPTZ(3),
    "returnCount" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "baselineWorkMs" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "TaskCollaborator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskParticipationArchive" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "currentTaskId" TEXT,
    "memberId" TEXT NOT NULL,
    "userId" TEXT,
    "memberName" TEXT,
    "role" TEXT NOT NULL,
    "status" "TaskStatus" NOT NULL,
    "completedAt" TIMESTAMPTZ(3),
    "returnedAt" TIMESTAMPTZ(3),
    "returnCount" INTEGER NOT NULL DEFAULT 0,
    "revision" INTEGER NOT NULL DEFAULT 0,
    "baselineWorkMs" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "removedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskParticipationArchive_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskViewer" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskViewer_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskFollower" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskFollower_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskComment" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "authorId" TEXT,
    "content" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'human',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isEdited" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskComment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskCommentReaction" (
    "id" TEXT NOT NULL,
    "commentId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "emoji" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskCommentReaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientBrand" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "tagline" TEXT,
    "voice" TEXT,
    "usageNotes" TEXT,
    "manualUrl" TEXT,
    "canvaUrl" TEXT,
    "logosUrl" TEXT,
    "colors" JSONB NOT NULL DEFAULT '[]',
    "fonts" JSONB NOT NULL DEFAULT '[]',
    "links" JSONB NOT NULL DEFAULT '[]',
    "source" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdById" TEXT,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ClientBrand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientBrandFile" (
    "id" TEXT NOT NULL,
    "brandId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "label" TEXT,
    "key" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT,
    "size" INTEGER,
    "storageArea" TEXT NOT NULL DEFAULT 'PLATFORM',
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deletedAt" TIMESTAMP(3),
    "deletedById" TEXT,

    CONSTRAINT "ClientBrandFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandAsset" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "value" TEXT NOT NULL,

    CONSTRAINT "BrandAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientFile" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bucketUrl" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'Entregable',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "mimeType" TEXT,
    "size" INTEGER,
    "deletedAt" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientLink" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientLink_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientTask" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "completed" BOOLEAN NOT NULL DEFAULT false,
    "dueDate" TIMESTAMP(3),
    "assigneeId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientTask_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ClientAnnouncement" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ClientAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FeedbackRecord" (
    "id" TEXT NOT NULL,
    "collaboratorId" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "type" "FeedbackType" NOT NULL DEFAULT 'ESCRITO',
    "date" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "strengths" TEXT NOT NULL,
    "improvementAreas" TEXT NOT NULL,
    "actionItems" TEXT NOT NULL,
    "privateNote" TEXT,
    "deletedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FeedbackRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyContext" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "vectorEmbeddings" vector(3072),
    "type" TEXT NOT NULL DEFAULT 'TEXT',
    "status" TEXT NOT NULL DEFAULT 'APPROVED',
    "clientId" TEXT,
    "metadata" JSONB,
    "maxStreak" INTEGER DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AgencyContext_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriaMemorySource" (
    "id" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourceRecordId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "subtitle" TEXT,
    "sourceUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "contentHash" TEXT,
    "clientId" TEXT,
    "sourceUpdatedAt" TIMESTAMP(3),
    "indexedAt" TIMESTAMP(3),
    "deletedAt" TIMESTAMP(3),
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BriaMemorySource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriaMemoryChunk" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "section" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contentHash" TEXT NOT NULL,
    "tokenEstimate" INTEGER NOT NULL,
    "embeddingModel" TEXT NOT NULL,
    "embedding" vector(1536),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BriaMemoryChunk_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriaObserverSignal" (
    "id" TEXT NOT NULL,
    "dedupeKey" TEXT NOT NULL,
    "detectorKey" TEXT NOT NULL,
    "sourceKind" TEXT NOT NULL,
    "sourceRecordId" TEXT,
    "sourceUrl" TEXT,
    "clientId" TEXT,
    "category" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "grounding" TEXT,
    "evidenceVersion" TEXT,
    "suggestedAction" TEXT,
    "confidence" DOUBLE PRECISION,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "metadata" JSONB,
    "firstDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastDetectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewedAt" TIMESTAMP(3),
    "snoozedUntil" TIMESTAMP(3),
    "dismissedAt" TIMESTAMP(3),
    "resolvedAt" TIMESTAMP(3),
    "archivedAt" TIMESTAMPTZ(3),
    "archiveReason" TEXT,
    "lastActionById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BriaObserverSignal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BriaObserverDetectorState" (
    "detectorKey" TEXT NOT NULL,
    "activatedAt" TIMESTAMPTZ(3) NOT NULL,
    "baselineArchivedAt" TIMESTAMPTZ(3),
    "lastScannedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "BriaObserverDetectorState_pkey" PRIMARY KEY ("detectorKey")
);

-- CreateTable
CREATE TABLE "SystemStreak" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "currentStreak" INTEGER NOT NULL DEFAULT 0,
    "highestStreak" INTEGER NOT NULL DEFAULT 0,
    "lastResetAt" TIMESTAMP(3),
    "lastIncrementedAt" TIMESTAMP(3),
    "cleanSinceAt" TIMESTAMPTZ,
    "trackingStartedAt" TIMESTAMPTZ,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SystemStreak_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AutomationConfig" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "storageState" JSONB,
    "monitoredChats" JSONB,
    "lastRun" TIMESTAMP(3),
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AutomationConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FlowMessage" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "authorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FlowMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GlobalAnnouncement" (
    "id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "authorId" TEXT,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "requestId" TEXT,
    "archivedAt" TIMESTAMPTZ(6),

    CONSTRAINT "GlobalAnnouncement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementFile" (
    "id" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "scope" TEXT,
    "announcementId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedAt" TIMESTAMPTZ(6),
    "purgedAt" TIMESTAMPTZ(6),

    CONSTRAINT "AnnouncementFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QuotationFile" (
    "id" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "uploadedById" TEXT,
    "quotationId" TEXT,
    "position" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "attachedAt" TIMESTAMPTZ(6),

    CONSTRAINT "QuotationFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementDelivery" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openedAt" TIMESTAMPTZ(6),
    "openedRevision" INTEGER,
    "dismissedAt" TIMESTAMPTZ(6),

    CONSTRAINT "AnnouncementDelivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AnnouncementEvent" (
    "id" TEXT NOT NULL,
    "announcementId" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "revision" INTEGER NOT NULL,
    "content" TEXT,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AnnouncementEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AgencyIntegration" (
    "id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "externalId" TEXT,
    "alias" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "clientId" TEXT,
    "credentials" JSONB,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AgencyIntegration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialImportBatch" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "sourceFilename" TEXT NOT NULL,
    "sourceHash" TEXT,
    "sourceSheets" JSONB NOT NULL,
    "status" "FinancialImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "summary" JSONB,
    "importedById" TEXT,
    "importedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialImportBatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialRecord" (
    "id" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "category" "FinancialCategory" NOT NULL,
    "type" "FinancialType" NOT NULL,
    "section" "FinancialSection",
    "date" TIMESTAMP(3) NOT NULL,
    "year" INTEGER,
    "month" INTEGER,
    "clientId" TEXT,
    "userId" TEXT,
    "createdById" TEXT,
    "accountId" TEXT,
    "importBatchId" TEXT,
    "description" TEXT,
    "sourceSheet" TEXT,
    "sourceRow" INTEGER,
    "sourceLabel" TEXT,
    "scenario" "FinancialScenario" NOT NULL DEFAULT 'ACTUAL',
    "status" "FinancialRecordStatus" NOT NULL DEFAULT 'POSTED',
    "origin" "FinancialRecordOrigin" NOT NULL DEFAULT 'MANUAL',
    "isProjection" BOOLEAN NOT NULL DEFAULT false,
    "counterparty" TEXT,
    "subcategory" TEXT,
    "reference" TEXT,
    "notes" TEXT,
    "attachmentUrl" TEXT,
    "attachmentName" TEXT,
    "attachmentMimeType" TEXT,
    "postedAt" TIMESTAMP(3),
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialRecordAllocation" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "category" "FinancialCategory" NOT NULL,
    "description" TEXT NOT NULL,
    "counterparty" TEXT,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialRecordAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialRecordDocument" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" TEXT,
    "voidedById" TEXT,

    CONSTRAINT "FinancialRecordDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" "FinancialAccountType" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "openingBalance" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "openingBalanceDate" TIMESTAMP(3) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "institution" TEXT,
    "holderName" TEXT,
    "holderType" "FinancialAccountHolderType" NOT NULL DEFAULT 'COMPANY',
    "identificationType" TEXT,
    "identificationNumber" TEXT,
    "lastFour" TEXT,
    "isThirdPartyHeld" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ThirdParty" (
    "id" TEXT NOT NULL,
    "roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "mergedIntoId" TEXT,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "legalName" TEXT,
    "documentType" TEXT,
    "documentNumber" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "bankName" TEXT,
    "bankAccountType" TEXT,
    "bankAccountNumber" TEXT,
    "teamMemberId" TEXT,
    "clientId" TEXT,
    "notes" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ThirdParty_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountsPayable" (
    "id" TEXT NOT NULL,
    "thirdPartyId" TEXT NOT NULL,
    "concept" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "documentNumber" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "dueDate" TIMESTAMP(3),
    "status" TEXT NOT NULL DEFAULT 'POR_PAGAR',
    "notes" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "voidedById" TEXT,
    "createdById" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountsPayable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayablePayment" (
    "id" TEXT NOT NULL,
    "payableId" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'PAGO',
    "offsetReceivablePaymentId" TEXT,
    "offsetRequestId" TEXT,
    "accountId" TEXT,
    "financialRecordId" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "reversedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayablePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountsPayableDocument" (
    "id" TEXT NOT NULL,
    "payableId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" TEXT,
    "voidedById" TEXT,

    CONSTRAINT "AccountsPayableDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankStatementImport" (
    "id" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "sourceFilename" TEXT NOT NULL,
    "sourceHash" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "openingBalance" DECIMAL(65,30) NOT NULL,
    "closingBalance" DECIMAL(65,30) NOT NULL,
    "importedById" TEXT,
    "importedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BankStatementImport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankTransaction" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "postedAt" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "balance" DECIMAL(65,30),
    "sourceRow" INTEGER NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "status" "BankTransactionStatus" NOT NULL DEFAULT 'UNMATCHED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankReconciliationMatch" (
    "id" TEXT NOT NULL,
    "bankTransactionId" TEXT NOT NULL,
    "financialRecordId" TEXT NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "confidence" DECIMAL(65,30) NOT NULL,
    "reason" TEXT NOT NULL,
    "status" "BankMatchStatus" NOT NULL DEFAULT 'PROPOSED',
    "approvedById" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectedById" TEXT,
    "rejectedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankReconciliationMatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialPeriod" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "status" "FinancialPeriodStatus" NOT NULL DEFAULT 'OPEN',
    "closedAt" TIMESTAMP(3),
    "closedById" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialPeriod_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialAuditEvent" (
    "id" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "action" "FinancialAuditAction" NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinancialAuditEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialMonthlySummary" (
    "id" TEXT NOT NULL,
    "year" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "scenario" "FinancialScenario" NOT NULL DEFAULT 'ACTUAL',
    "importBatchId" TEXT NOT NULL,
    "explicitIncome" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "calculatedIncome" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "explicitAdminCost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "calculatedAdminCost" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "explicitOperatingExpense" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "calculatedOperatingExpense" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "explicitFinancing" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "calculatedFinancing" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "explicitDebt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "calculatedDebt" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "netResult" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialMonthlySummary_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollPosition" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPosition_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialCollaborator" (
    "id" TEXT NOT NULL,
    "thirdPartyId" TEXT,
    "displayName" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "userId" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialCollaborator_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinancialImportAlias" (
    "id" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'PAYROLL',
    "sourceLabel" TEXT NOT NULL,
    "normalizedLabel" TEXT NOT NULL,
    "collaboratorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "FinancialImportAlias_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollContract" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "collaboratorId" TEXT,
    "positionId" TEXT,
    "importBatchId" TEXT,
    "baseSalary" DECIMAL(65,30) NOT NULL,
    "socialSecurity" DECIMAL(65,30) NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3),
    "sourceSheet" TEXT,
    "sourceRow" INTEGER,
    "sourceLabel" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollContract_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollTransaction" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "contractId" TEXT NOT NULL,
    "month" INTEGER NOT NULL,
    "year" INTEGER NOT NULL,
    "periodKey" TEXT NOT NULL DEFAULT 'MONTHLY',
    "serviceStart" DATE,
    "serviceEnd" DATE,
    "periodDetails" JSONB,
    "creationRequestId" TEXT,
    "voidedAt" TIMESTAMP(3),
    "voidReason" TEXT,
    "baseSalary" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "socialSecurity" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "grossAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "deductions" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "status" "PayrollTransactionStatus" NOT NULL DEFAULT 'DRAFT',
    "approvedAt" TIMESTAMP(3),
    "paidAt" TIMESTAMP(3),
    "financialRecordId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollPayment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "accountId" TEXT,
    "financialRecordId" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "reversedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollPayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayrollAdjustment" (
    "id" TEXT NOT NULL,
    "transactionId" TEXT NOT NULL,
    "type" "AdjustmentType" NOT NULL,
    "amount" DECIMAL(65,30) NOT NULL,
    "description" TEXT,
    "receivablePaymentId" TEXT,
    "requestId" TEXT,
    "detail" JSONB,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "reversedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccountsReceivable" (
    "id" TEXT NOT NULL,
    "thirdPartyId" TEXT,
    "barterPaymentId" TEXT,
    "beneficiaryThirdPartyId" TEXT,
    "clientId" TEXT,
    "loanCollaboratorId" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'CLIENTE',
    "counterpartyType" TEXT,
    "counterpartyName" TEXT,
    "loanRecordId" TEXT,
    "number" INTEGER,
    "issuedAt" TIMESTAMP(3),
    "issuedById" TEXT,
    "concept" TEXT,
    "servicePeriod" TEXT,
    "pdfStorageKey" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "exchangeRate" DECIMAL(65,30),
    "exchangeRateSource" TEXT,
    "exchangeRateDate" TEXT,
    "foreignAmount" DECIMAL(65,30),
    "importBatchId" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "period" TIMESTAMP(3) NOT NULL,
    "year" INTEGER,
    "month" INTEGER,
    "dueDate" TIMESTAMP(3),
    "status" "ReceivableStatus" NOT NULL DEFAULT 'DEBE',
    "origin" "FinancialRecordOrigin" NOT NULL DEFAULT 'MANUAL',
    "notes" TEXT,
    "comments" TEXT,
    "sourceSheet" TEXT,
    "sourceRow" INTEGER,
    "sourceLabel" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccountsReceivable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivableItem" (
    "id" TEXT NOT NULL,
    "receivableId" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceivableItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivablePayment" (
    "id" TEXT NOT NULL,
    "receivableId" TEXT NOT NULL,
    "accountId" TEXT,
    "financialRecordId" TEXT,
    "amount" DECIMAL(65,30) NOT NULL,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "reference" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "reversedAt" TIMESTAMP(3),
    "reversalReason" TEXT,
    "reversedById" TEXT,
    "kind" TEXT NOT NULL DEFAULT 'PAGO',
    "detail" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ReceivablePayment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceivablePaymentDocument" (
    "id" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" TEXT,
    "voidedById" TEXT,

    CONSTRAINT "ReceivablePaymentDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServiceCatalog" (
    "id" TEXT NOT NULL,
    "category" "ServiceCategory" NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "description_html" TEXT,
    "costo_real_estimado" DECIMAL(65,30),
    "valor_neto" DECIMAL(65,30) NOT NULL,
    "valor_neto_actual" DECIMAL(65,30) NOT NULL,
    "precio_comercial_sugerido" DECIMAL(65,30),
    "precio_variable" BOOLEAN NOT NULL DEFAULT false,
    "activo" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "ServiceCatalog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Quotation" (
    "id" TEXT NOT NULL,
    "consecutive" SERIAL NOT NULL,
    "uuid_slug" TEXT NOT NULL,
    "emisor_type" "EmisorType" NOT NULL,
    "status" "QuotationStatus" NOT NULL DEFAULT 'ACTIVA',
    "client_name" TEXT NOT NULL,
    "client_company" TEXT,
    "client_email" TEXT NOT NULL,
    "client_phone" TEXT NOT NULL DEFAULT '',
    "is_tax_exempt" BOOLEAN NOT NULL DEFAULT false,
    "items" JSONB NOT NULL,
    "proposal_details" JSONB,
    "duration_months" INTEGER NOT NULL DEFAULT 1,
    "discount_type" "QuotationDiscountType",
    "discount_value" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "discount_label" TEXT,
    "discount_amount" DECIMAL(65,30) NOT NULL DEFAULT 0,
    "currency" "CurrencyType" NOT NULL DEFAULT 'COP',
    "exchange_rate" DECIMAL(65,30),
    "exchange_rate_source" TEXT,
    "exchange_rate_date" TIMESTAMP(3),
    "subtotal" DECIMAL(65,30) NOT NULL,
    "tax_amount" DECIMAL(65,30) NOT NULL,
    "total_amount" DECIMAL(65,30) NOT NULL,
    "terms_and_conditions" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "issued_at" TIMESTAMP(3),
    "reactivated_at" TIMESTAMP(3),
    "accepted_at" TIMESTAMP(3),
    "expires_at" TIMESTAMP(3) NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lead_id" TEXT,

    CONSTRAINT "Quotation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmLead" (
    "id" TEXT NOT NULL,
    "consecutive" SERIAL NOT NULL,
    "legacyCode" TEXT,
    "origin" TEXT NOT NULL DEFAULT 'OTRO',
    "originDetail" TEXT,
    "enteredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "enteredAtEstimated" BOOLEAN NOT NULL DEFAULT false,
    "contactName" TEXT,
    "company" TEXT,
    "companyKey" TEXT,
    "jobTitle" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "linkedinUrl" TEXT,
    "serviceInterest" TEXT,
    "language" TEXT,
    "allowedContact" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'MEDIA',
    "publishedAt" DATE,
    "callDeadlineAt" DATE,
    "firstContactAt" TIMESTAMPTZ,
    "proposalSentAt" TIMESTAMPTZ,
    "lastActivityAt" TIMESTAMPTZ,
    "closedAt" TIMESTAMPTZ,
    "stage" TEXT NOT NULL DEFAULT 'POR_GESTIONAR',
    "trafficLightOverride" TEXT,
    "trafficLightReason" TEXT,
    "nextAction" TEXT,
    "nextFollowUpAt" DATE,
    "ownerId" TEXT,
    "quotedValue" DECIMAL(14,2),
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "lostReason" TEXT,
    "clientId" TEXT,
    "quotationId" TEXT,
    "notes" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "archivedAt" TIMESTAMPTZ,

    CONSTRAINT "CrmLead_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmFollowUpAlert" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "cycleStart" TIMESTAMPTZ NOT NULL,
    "step" INTEGER NOT NULL,
    "kind" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmFollowUpAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionAlert" (
    "id" TEXT NOT NULL,
    "subjectId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "cycle" TEXT NOT NULL,
    "step" INTEGER NOT NULL,
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionActivity" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "receivableId" TEXT,
    "channel" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'MANUAL',
    "noticeId" TEXT,
    "authorId" TEXT,
    "authorName" TEXT,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CollectionSetting" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "paymentTermDays" INTEGER NOT NULL DEFAULT 15,
    "monthlyAlertCount" INTEGER NOT NULL DEFAULT 2,
    "oneOffFirstAlertDays" INTEGER NOT NULL DEFAULT 15,
    "repeatDays" INTEGER NOT NULL DEFAULT 7,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CollectionSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectFormalization" (
    "id" TEXT NOT NULL,
    "quotationId" TEXT NOT NULL,
    "clientId" TEXT,
    "advanceReceivableId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "requestedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "requestedById" TEXT,
    "exceptionAt" TIMESTAMPTZ,
    "exceptionById" TEXT,
    "exceptionByName" TEXT,
    "exceptionReason" TEXT,
    "exceptionConditions" TEXT,
    "exceptionPaymentDate" TEXT,
    "enabledAt" TIMESTAMPTZ,
    "projectManagerNotified" BOOLEAN NOT NULL DEFAULT false,
    "requiresContract" BOOLEAN NOT NULL DEFAULT true,
    "requiresAdvance" BOOLEAN NOT NULL DEFAULT true,
    "requirementsNote" TEXT,
    "requirementsChangedAt" TIMESTAMPTZ,
    "requirementsChangedById" TEXT,
    "requirementsChangedByName" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectFormalization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectOperation" (
    "id" TEXT NOT NULL,
    "formalizationId" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "modality" TEXT,
    "startDate" TEXT,
    "endDate" TEXT,
    "projectManagerId" TEXT,
    "sourceSnapshot" JSONB NOT NULL,
    "deliverables" JSONB NOT NULL DEFAULT '[]',
    "notes" TEXT NOT NULL DEFAULT '',
    "productionDays" INTEGER,
    "productionHours" DOUBLE PRECISION,
    "reportRequired" BOOLEAN,
    "reviewStatus" TEXT NOT NULL DEFAULT 'PENDIENTE',
    "revision" INTEGER NOT NULL DEFAULT 1,
    "reviewedAt" TIMESTAMPTZ,
    "reviewedById" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProjectOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProjectFormalizationDocument" (
    "id" TEXT NOT NULL,
    "formalizationId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "uploadedById" TEXT,
    "uploadedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "kind" TEXT NOT NULL DEFAULT 'CONTRATO',
    "note" TEXT,
    "voidedAt" TIMESTAMPTZ,
    "voidReason" TEXT,
    "voidedById" TEXT,
    "extendsContractUntil" TEXT,
    "previousContractEnd" TEXT,

    CONSTRAINT "ProjectFormalizationDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContractCycleAlert" (
    "id" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "cycleKey" TEXT NOT NULL,
    "step" TEXT NOT NULL,
    "sentAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ContractCycleAlert_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmSetting" (
    "id" TEXT NOT NULL DEFAULT 'global',
    "followUpReminderDays" INTEGER[] DEFAULT ARRAY[5, 10, 15, 20]::INTEGER[],
    "followUpReviewDay" INTEGER NOT NULL DEFAULT 30,
    "updatedById" TEXT,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmSetting_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmActivity" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "note" TEXT,
    "result" TEXT,
    "nextAction" TEXT,
    "nextFollowUpAt" DATE,
    "fromStage" TEXT,
    "toStage" TEXT,
    "authorId" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "editedAt" TIMESTAMPTZ,

    CONSTRAINT "CrmActivity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmWhatsAppContact" (
    "id" TEXT NOT NULL,
    "waId" TEXT NOT NULL,
    "phone" TEXT,
    "phoneKey" TEXT,
    "profileName" TEXT,
    "leadId" TEXT,
    "lastInboundAt" TIMESTAMPTZ,
    "lastOutboundAt" TIMESTAMPTZ,
    "welcomedAt" TIMESTAMPTZ,
    "dataAuthorizedAt" TIMESTAMPTZ,
    "dataAuthorizationVersion" TEXT,
    "createdLeadId" TEXT,
    "botPausedAt" TIMESTAMPTZ,
    "botPausedReason" TEXT,
    "consentReminderAt" TIMESTAMPTZ,
    "brief" JSONB,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmWhatsAppContact_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmWhatsAppMessage" (
    "id" TEXT NOT NULL,
    "contactId" TEXT NOT NULL,
    "leadId" TEXT,
    "direction" TEXT NOT NULL,
    "author" TEXT NOT NULL,
    "authorId" TEXT,
    "authorName" TEXT,
    "metaMessageId" TEXT,
    "type" TEXT NOT NULL DEFAULT 'text',
    "text" TEXT NOT NULL,
    "referral" JSONB,
    "status" TEXT,
    "error" TEXT,
    "occurredAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmWhatsAppMessage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CrmRequest" (
    "id" TEXT NOT NULL,
    "leadId" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "answers" JSONB NOT NULL,
    "services" JSONB NOT NULL DEFAULT '[]',
    "suggestedItems" JSONB NOT NULL DEFAULT '[]',
    "meta" JSONB,
    "receivedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CrmRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricReport" (
    "id" TEXT NOT NULL,
    "clientId" TEXT NOT NULL,
    "periodKind" "MetricPeriodKind" NOT NULL,
    "startDate" TIMESTAMP(3) NOT NULL,
    "endDate" TIMESTAMP(3) NOT NULL,
    "status" "MetricReportStatus" NOT NULL DEFAULT 'DRAFT',
    "normalizedMetrics" JSONB NOT NULL,
    "narrative" JSONB NOT NULL,
    "sections" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetricReport_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MetricReportSource" (
    "id" TEXT NOT NULL,
    "reportId" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "platform" "MetricSourcePlatform" NOT NULL DEFAULT 'META_ADS',
    "screenType" TEXT NOT NULL,
    "extractionData" JSONB NOT NULL,
    "confidence" DOUBLE PRECISION NOT NULL,
    "warnings" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MetricReportSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TaskChangeEvent" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "actorId" TEXT,
    "kind" TEXT NOT NULL,
    "fromValue" TEXT,
    "toValue" TEXT,
    "occurredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TaskChangeEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AiGovernanceSystem_ownerId_idx" ON "AiGovernanceSystem"("ownerId");

-- CreateIndex
CREATE INDEX "AiGovernanceSystem_createdAt_id_idx" ON "AiGovernanceSystem"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AiGovernanceRisk_ownerId_idx" ON "AiGovernanceRisk"("ownerId");

-- CreateIndex
CREATE INDEX "AiGovernanceRisk_clientId_idx" ON "AiGovernanceRisk"("clientId");

-- CreateIndex
CREATE INDEX "AiGovernanceRisk_systemId_idx" ON "AiGovernanceRisk"("systemId");

-- CreateIndex
CREATE INDEX "AiGovernanceRisk_createdAt_id_idx" ON "AiGovernanceRisk"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AiGovernanceAuthorization_ownerId_idx" ON "AiGovernanceAuthorization"("ownerId");

-- CreateIndex
CREATE INDEX "AiGovernanceAuthorization_clientId_idx" ON "AiGovernanceAuthorization"("clientId");

-- CreateIndex
CREATE INDEX "AiGovernanceAuthorization_systemId_idx" ON "AiGovernanceAuthorization"("systemId");

-- CreateIndex
CREATE INDEX "AiGovernanceAuthorization_riskId_idx" ON "AiGovernanceAuthorization"("riskId");

-- CreateIndex
CREATE INDEX "AiGovernanceAuthorization_createdAt_id_idx" ON "AiGovernanceAuthorization"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AiGovernanceIncident_ownerId_idx" ON "AiGovernanceIncident"("ownerId");

-- CreateIndex
CREATE INDEX "AiGovernanceIncident_clientId_idx" ON "AiGovernanceIncident"("clientId");

-- CreateIndex
CREATE INDEX "AiGovernanceIncident_createdAt_id_idx" ON "AiGovernanceIncident"("createdAt", "id");

-- CreateIndex
CREATE INDEX "AiGovernanceIncident_status_notificationDueAt_idx" ON "AiGovernanceIncident"("status", "notificationDueAt");

-- CreateIndex
CREATE INDEX "AiGovernanceEvent_entityType_entityId_createdAt_idx" ON "AiGovernanceEvent"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AiGovernanceEvent_actorId_idx" ON "AiGovernanceEvent"("actorId");

-- CreateIndex
CREATE INDEX "ServiceHealthCheck_checkedAt_idx" ON "ServiceHealthCheck"("checkedAt");

-- CreateIndex
CREATE INDEX "ServiceHealthCheck_serviceId_checkedAt_idx" ON "ServiceHealthCheck"("serviceId", "checkedAt");

-- CreateIndex
CREATE INDEX "AiUsageEvent_occurredAt_idx" ON "AiUsageEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "AiUsageEvent_actorId_occurredAt_idx" ON "AiUsageEvent"("actorId", "occurredAt");

-- CreateIndex
CREATE INDEX "AiUsageEvent_clientId_occurredAt_idx" ON "AiUsageEvent"("clientId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "DataSubjectRequest_consecutive_key" ON "DataSubjectRequest"("consecutive");

-- CreateIndex
CREATE INDEX "DataSubjectRequest_status_receivedOn_idx" ON "DataSubjectRequest"("status", "receivedOn");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "RecognitionAward_dedupeKey_key" ON "RecognitionAward"("dedupeKey");

-- CreateIndex
CREATE INDEX "RecognitionAward_recipientId_seenAt_occurredAt_idx" ON "RecognitionAward"("recipientId", "seenAt", "occurredAt");

-- CreateIndex
CREATE INDEX "RecognitionAward_taskId_idx" ON "RecognitionAward"("taskId");

-- CreateIndex
CREATE INDEX "RecognitionAward_planId_idx" ON "RecognitionAward"("planId");

-- CreateIndex
CREATE INDEX "RecognitionTaskState_dayKey_idx" ON "RecognitionTaskState"("dayKey");

-- CreateIndex
CREATE INDEX "RecognitionTaskState_recipientId_dayKey_idx" ON "RecognitionTaskState"("recipientId", "dayKey");

-- CreateIndex
CREATE INDEX "RecognitionTaskState_recipientId_weekKey_idx" ON "RecognitionTaskState"("recipientId", "weekKey");

-- CreateIndex
CREATE UNIQUE INDEX "MeetingMinute_externalId_key" ON "MeetingMinute"("externalId");

-- CreateIndex
CREATE INDEX "MeetingMinute_status_meetingAt_idx" ON "MeetingMinute"("status", "meetingAt");

-- CreateIndex
CREATE INDEX "MeetingMinute_deletedAt_meetingAt_idx" ON "MeetingMinute"("deletedAt", "meetingAt");

-- CreateIndex
CREATE INDEX "MeetingMinute_meetingAt_idx" ON "MeetingMinute"("meetingAt");

-- CreateIndex
CREATE INDEX "MeetingMinute_organizerEmail_idx" ON "MeetingMinute"("organizerEmail");

-- CreateIndex
CREATE INDEX "DriveFolder_parentId_deletedAt_name_idx" ON "DriveFolder"("parentId", "deletedAt", "name");

-- CreateIndex
CREATE INDEX "DriveFolder_deletedAt_updatedAt_idx" ON "DriveFolder"("deletedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "DriveFolderUnlock_userId_sessionHash_idx" ON "DriveFolderUnlock"("userId", "sessionHash");

-- CreateIndex
CREATE INDEX "DriveFolderUnlock_expiresAt_idx" ON "DriveFolderUnlock"("expiresAt");

-- CreateIndex
CREATE INDEX "DriveFile_folderId_deletedAt_name_idx" ON "DriveFile"("folderId", "deletedAt", "name");

-- CreateIndex
CREATE INDEX "DriveFile_deletedAt_updatedAt_idx" ON "DriveFile"("deletedAt", "updatedAt");

-- CreateIndex
CREATE INDEX "DriveFile_source_category_idx" ON "DriveFile"("source", "category");

-- CreateIndex
CREATE UNIQUE INDEX "DriveFile_storageArea_storageKey_key" ON "DriveFile"("storageArea", "storageKey");

-- CreateIndex
CREATE INDEX "PasswordResetCode_email_idx" ON "PasswordResetCode"("email");

-- CreateIndex
CREATE INDEX "PasswordResetCode_userId_idx" ON "PasswordResetCode"("userId");

-- CreateIndex
CREATE INDEX "PasswordResetCode_expiresAt_idx" ON "PasswordResetCode"("expiresAt");

-- CreateIndex
CREATE INDEX "UserNote_userId_updatedAt_idx" ON "UserNote"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "ImportantNotice_user_open_idx" ON "ImportantNotice"("userId", "resolvedAt");

-- CreateIndex
CREATE INDEX "ImportantNotice_user_decided_idx" ON "ImportantNotice"("userId", "decidedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PushSubscription_endpoint_key" ON "PushSubscription"("endpoint");

-- CreateIndex
CREATE INDEX "PushSubscription_userId_isActive_idx" ON "PushSubscription"("userId", "isActive");

-- CreateIndex
CREATE INDEX "OperationalTraceEvent_actorId_eventType_occurredAt_idx" ON "OperationalTraceEvent"("actorId", "eventType", "occurredAt");

-- CreateIndex
CREATE INDEX "OperationalTraceEvent_subjectUserId_occurredAt_idx" ON "OperationalTraceEvent"("subjectUserId", "occurredAt");

-- CreateIndex
CREATE INDEX "OperationalTraceEvent_taskId_occurredAt_idx" ON "OperationalTraceEvent"("taskId", "occurredAt");

-- CreateIndex
CREATE INDEX "OperationalTraceEvent_eventType_occurredAt_idx" ON "OperationalTraceEvent"("eventType", "occurredAt");

-- CreateIndex
CREATE INDEX "OperationalTraceEvent_occurredAt_idx" ON "OperationalTraceEvent"("occurredAt");

-- CreateIndex
CREATE INDEX "GeneralChatMessage_channel_page_idx" ON "GeneralChatMessage"("channelId", "createdAt", "id");

-- CreateIndex
CREATE INDEX "GeneralChatMessage_reply_idx" ON "GeneralChatMessage"("replyToId");

-- CreateIndex
CREATE INDEX "TeamChatMember_user_idx" ON "TeamChatMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamChatUpload_storageKey_key" ON "TeamChatUpload"("storageKey");

-- CreateIndex
CREATE INDEX "TeamChatUpload_staging_idx" ON "TeamChatUpload"("createdAt", "state");

-- CreateIndex
CREATE INDEX "TeamChatUpload_channel_idx" ON "TeamChatUpload"("channelId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamChatUpload_ownerId_requestId_key" ON "TeamChatUpload"("ownerId", "requestId");

-- CreateIndex
CREATE INDEX "TeamChatAttachment_upload_idx" ON "TeamChatAttachment"("uploadId");

-- CreateIndex
CREATE INDEX "TeamChatReaction_user_idx" ON "TeamChatReaction"("userId");

-- CreateIndex
CREATE INDEX "TeamChatEvent_channel_idx" ON "TeamChatEvent"("channelId", "seq");

-- CreateIndex
CREATE INDEX "TeamChatEvent_message_idx" ON "TeamChatEvent"("messageId");

-- CreateIndex
CREATE UNIQUE INDEX "Client_slug_key" ON "Client"("slug");

-- CreateIndex
CREATE INDEX "Client_isArchived_responsibleId_idx" ON "Client"("isArchived", "responsibleId");

-- CreateIndex
CREATE INDEX "Client_projectManagerId_idx" ON "Client"("projectManagerId");

-- CreateIndex
CREATE INDEX "ClientContract_clientId_startDate_idx" ON "ClientContract"("clientId", "startDate");

-- CreateIndex
CREATE INDEX "ClientContractDecision_contractId_createdAt_idx" ON "ClientContractDecision"("contractId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClientMonthlyReport_clientId_year_month_key" ON "ClientMonthlyReport"("clientId", "year", "month");

-- CreateIndex
CREATE INDEX "ClientWorkAuthorization_clientId_createdAt_idx" ON "ClientWorkAuthorization"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionDay_eventId_key" ON "ProductionDay"("eventId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionDay_taskId_key" ON "ProductionDay"("taskId");

-- CreateIndex
CREATE UNIQUE INDEX "ProductionDay_importKey_key" ON "ProductionDay"("importKey");

-- CreateIndex
CREATE INDEX "ProductionDay_clientId_date_idx" ON "ProductionDay"("clientId", "date");

-- CreateIndex
CREATE INDEX "ProductionDay_date_idx" ON "ProductionDay"("date");

-- CreateIndex
CREATE INDEX "ClientSuspension_clientId_createdAt_idx" ON "ClientSuspension"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ExternalPlanSnapshot_clientId_year_month_key" ON "ExternalPlanSnapshot"("clientId", "year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "UnbackedWorkAlert_clientId_monthKey_key" ON "UnbackedWorkAlert"("clientId", "monthKey");

-- CreateIndex
CREATE UNIQUE INDEX "ClientMonthlyClose_clientId_year_month_key" ON "ClientMonthlyClose"("clientId", "year", "month");

-- CreateIndex
CREATE INDEX "ClientObservation_clientId_createdAt_idx" ON "ClientObservation"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ClientHealth_clientId_month_year_key" ON "ClientHealth"("clientId", "month", "year");

-- CreateIndex
CREATE INDEX "Board_clientId_updatedAt_idx" ON "Board"("clientId", "updatedAt");

-- CreateIndex
CREATE INDEX "BoardItem_boardId_createdAt_idx" ON "BoardItem"("boardId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContentPlan_shareToken_key" ON "ContentPlan"("shareToken");

-- CreateIndex
CREATE INDEX "ContentPlan_clientId_deletedAt_year_month_idx" ON "ContentPlan"("clientId", "deletedAt", "year", "month");

-- CreateIndex
CREATE INDEX "ContentPlan_ownerId_deletedAt_idx" ON "ContentPlan"("ownerId", "deletedAt");

-- CreateIndex
CREATE INDEX "ContentPlan_briaReviewState_briaReviewRequestedAt_idx" ON "ContentPlan"("briaReviewState", "briaReviewRequestedAt");

-- CreateIndex
CREATE INDEX "ContentPlan_briaReviewState_briaReviewStartedAt_idx" ON "ContentPlan"("briaReviewState", "briaReviewStartedAt");

-- CreateIndex
CREATE INDEX "ContentItem_planId_deletedAt_publishDate_idx" ON "ContentItem"("planId", "deletedAt", "publishDate");

-- CreateIndex
CREATE INDEX "ContentItem_status_publishDate_idx" ON "ContentItem"("status", "publishDate");

-- CreateIndex
CREATE INDEX "ContentItemPeriodChange_itemId_createdAt_idx" ON "ContentItemPeriodChange"("itemId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentPlanReview_planId_createdAt_idx" ON "ContentPlanReview"("planId", "createdAt");

-- CreateIndex
CREATE INDEX "ContentPlanReview_status_createdAt_idx" ON "ContentPlanReview"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContentPlanReview_planId_analysisHash_key" ON "ContentPlanReview"("planId", "analysisHash");

-- CreateIndex
CREATE INDEX "ContentPlanReviewFinding_planId_status_severity_idx" ON "ContentPlanReviewFinding"("planId", "status", "severity");

-- CreateIndex
CREATE INDEX "ContentPlanReviewFinding_itemId_idx" ON "ContentPlanReviewFinding"("itemId");

-- CreateIndex
CREATE INDEX "ContentPlanReviewFinding_lastReviewId_idx" ON "ContentPlanReviewFinding"("lastReviewId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentPlanReviewFinding_planId_fingerprint_key" ON "ContentPlanReviewFinding"("planId", "fingerprint");

-- CreateIndex
CREATE INDEX "ContentItemDeliveryChange_contentItemId_at_idx" ON "ContentItemDeliveryChange"("contentItemId", "at");

-- CreateIndex
CREATE UNIQUE INDEX "ContentItemDeliveryChange_contentItemId_revision_key" ON "ContentItemDeliveryChange"("contentItemId", "revision");

-- CreateIndex
CREATE INDEX "ContentItemDeliveryUpload_state_expiresAt_idx" ON "ContentItemDeliveryUpload"("state", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContentItemDeliveryUpload_contentItemId_requestId_key" ON "ContentItemDeliveryUpload"("contentItemId", "requestId");

-- CreateIndex
CREATE INDEX "ContentAssetDeletion_availableAt_idx" ON "ContentAssetDeletion"("availableAt");

-- CreateIndex
CREATE INDEX "ContentAssetDeletion_contentItemId_idx" ON "ContentAssetDeletion"("contentItemId");

-- CreateIndex
CREATE UNIQUE INDEX "ContentAssetDeletion_storageArea_storageKey_key" ON "ContentAssetDeletion"("storageArea", "storageKey");

-- CreateIndex
CREATE INDEX "ContentItemFinalAsset_contentItemId_position_createdAt_idx" ON "ContentItemFinalAsset"("contentItemId", "position", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ContentItemFinalAsset_storageArea_storageKey_key" ON "ContentItemFinalAsset"("storageArea", "storageKey");

-- CreateIndex
CREATE INDEX "ClientSocialAccount_platform_externalId_idx" ON "ClientSocialAccount"("platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientSocialAccount_clientId_platform_externalId_key" ON "ClientSocialAccount"("clientId", "platform", "externalId");

-- CreateIndex
CREATE UNIQUE INDEX "ClientAdAccount_clientId_adAccountId_key" ON "ClientAdAccount"("clientId", "adAccountId");

-- CreateIndex
CREATE INDEX "AdBudget_clientId_idx" ON "AdBudget"("clientId");

-- CreateIndex
CREATE INDEX "AdBudget_responsibleId_idx" ON "AdBudget"("responsibleId");

-- CreateIndex
CREATE UNIQUE INDEX "AdBudgetCycle_budgetId_cycleKey_key" ON "AdBudgetCycle"("budgetId", "cycleKey");

-- CreateIndex
CREATE INDEX "AdSpendReading_cycleId_createdAt_idx" ON "AdSpendReading"("cycleId", "createdAt");

-- CreateIndex
CREATE INDEX "AdMetaCampaign_budgetId_idx" ON "AdMetaCampaign"("budgetId");

-- CreateIndex
CREATE INDEX "AdMetaCampaign_adAccountId_idx" ON "AdMetaCampaign"("adAccountId");

-- CreateIndex
CREATE INDEX "AdCampaign_budgetId_idx" ON "AdCampaign"("budgetId");

-- CreateIndex
CREATE INDEX "AdBudgetEvent_budgetId_createdAt_idx" ON "AdBudgetEvent"("budgetId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AdBudgetAlert_budgetId_cycleKey_step_key" ON "AdBudgetAlert"("budgetId", "cycleKey", "step");

-- CreateIndex
CREATE INDEX "SocialPublication_status_scheduledAt_idx" ON "SocialPublication"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "SocialPublication_status_nextAttemptAt_idx" ON "SocialPublication"("status", "nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "SocialPublication_contentItemId_socialAccountId_key" ON "SocialPublication"("contentItemId", "socialAccountId");

-- CreateIndex
CREATE UNIQUE INDEX "Integration_clientId_provider_key" ON "Integration"("clientId", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "ClientEditorialCriterion_requestId_key" ON "ClientEditorialCriterion"("requestId");

-- CreateIndex
CREATE INDEX "ClientEditorialCriterion_clientId_status_idx" ON "ClientEditorialCriterion"("clientId", "status");

-- CreateIndex
CREATE INDEX "ClientEditorialCriterion_sourcePlanId_idx" ON "ClientEditorialCriterion"("sourcePlanId");

-- CreateIndex
CREATE INDEX "ClientEditorialCriterion_sourceFindingId_idx" ON "ClientEditorialCriterion"("sourceFindingId");

-- CreateIndex
CREATE UNIQUE INDEX "TeamMember_userId_key" ON "TeamMember"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "OperationalEvent_requestId_key" ON "OperationalEvent"("requestId");

-- CreateIndex
CREATE INDEX "OperationalEvent_startAt_idx" ON "OperationalEvent"("startAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_googleCalendarId_googleEventId_idx" ON "OperationalEvent"("googleCalendarId", "googleEventId");

-- CreateIndex
CREATE INDEX "OperationalEvent_googleConnectionId_googleCalendarId_google_idx" ON "OperationalEvent"("googleConnectionId", "googleCalendarId", "googleEventId");

-- CreateIndex
CREATE INDEX "OperationalEvent_createdById_createdAt_idx" ON "OperationalEvent"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "OperationalEvent_googleSyncStatus_googleNextRetryAt_idx" ON "OperationalEvent"("googleSyncStatus", "googleNextRetryAt");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarConnection_email_key" ON "GoogleCalendarConnection"("email");

-- CreateIndex
CREATE INDEX "GoogleCalendarConnection_isActive_idx" ON "GoogleCalendarConnection"("isActive");

-- CreateIndex
CREATE INDEX "GoogleCalendarEventLink_operationalEventId_idx" ON "GoogleCalendarEventLink"("operationalEventId");

-- CreateIndex
CREATE INDEX "GoogleCalendarEventLink_googleICalUID_idx" ON "GoogleCalendarEventLink"("googleICalUID");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarEventLink_connectionId_calendarId_googleEvent_key" ON "GoogleCalendarEventLink"("connectionId", "calendarId", "googleEventId");

-- CreateIndex
CREATE UNIQUE INDEX "GoogleCalendarSyncChannel_channelId_key" ON "GoogleCalendarSyncChannel"("channelId");

-- CreateIndex
CREATE INDEX "GoogleCalendarSyncChannel_connectionId_idx" ON "GoogleCalendarSyncChannel"("connectionId");

-- CreateIndex
CREATE INDEX "GoogleCalendarSyncChannel_expiresAt_idx" ON "GoogleCalendarSyncChannel"("expiresAt");

-- CreateIndex
CREATE INDEX "Task_assigneeId_status_dueDate_idx" ON "Task"("assigneeId", "status", "dueDate");

-- CreateIndex
CREATE INDEX "Task_assigneeId_focusDeadlineAt_idx" ON "Task"("assigneeId", "focusDeadlineAt");

-- CreateIndex
CREATE INDEX "Task_creatorId_status_createdAt_idx" ON "Task"("creatorId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Task_creatorId_status_returnedAt_idx" ON "Task"("creatorId", "status", "returnedAt");

-- CreateIndex
CREATE INDEX "Task_clientId_status_createdAt_idx" ON "Task"("clientId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Task_status_completedAt_idx" ON "Task"("status", "completedAt");

-- CreateIndex
CREATE INDEX "Task_assigneeStatus_assigneeCompletedAt_idx" ON "Task"("assigneeStatus", "assigneeCompletedAt");

-- CreateIndex
CREATE INDEX "Task_contentItemId_title_idx" ON "Task"("contentItemId", "title");

-- CreateIndex
CREATE INDEX "TaskDeliverable_taskId_position_idx" ON "TaskDeliverable"("taskId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "TaskDeliverable_storageArea_storageKey_key" ON "TaskDeliverable"("storageArea", "storageKey");

-- CreateIndex
CREATE UNIQUE INDEX "TaskDeliverableEvent_taskId_requestId_key" ON "TaskDeliverableEvent"("taskId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskDeliverableEvent_taskId_revision_key" ON "TaskDeliverableEvent"("taskId", "revision");

-- CreateIndex
CREATE INDEX "TaskDeliverableCleanup_nextAttemptAt_idx" ON "TaskDeliverableCleanup"("nextAttemptAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaskDeliverableCleanup_storageArea_storageKey_key" ON "TaskDeliverableCleanup"("storageArea", "storageKey");

-- CreateIndex
CREATE INDEX "TaskWorkCycle_taskId_closedAt_idx" ON "TaskWorkCycle"("taskId", "closedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaskWorkCycle_taskId_sequence_key" ON "TaskWorkCycle"("taskId", "sequence");

-- CreateIndex
CREATE INDEX "TaskWorkSession_taskId_startedAt_idx" ON "TaskWorkSession"("taskId", "startedAt");

-- CreateIndex
CREATE INDEX "TaskWorkSession_workerId_endedAt_idx" ON "TaskWorkSession"("workerId", "endedAt");

-- CreateIndex
CREATE INDEX "TaskWorkSession_cycleId_startedAt_idx" ON "TaskWorkSession"("cycleId", "startedAt");

-- CreateIndex
CREATE INDEX "TaskAttachment_taskId_idx" ON "TaskAttachment"("taskId");

-- CreateIndex
CREATE INDEX "TaskAttachment_commentId_idx" ON "TaskAttachment"("commentId");

-- CreateIndex
CREATE INDEX "TaskAttachment_purge_idx" ON "TaskAttachment"("purgeState");

-- CreateIndex
CREATE INDEX "TaskCollaborator_memberId_idx" ON "TaskCollaborator"("memberId");

-- CreateIndex
CREATE INDEX "TaskCollaborator_status_completedAt_idx" ON "TaskCollaborator"("status", "completedAt");

-- CreateIndex
CREATE UNIQUE INDEX "TaskCollaborator_taskId_memberId_key" ON "TaskCollaborator"("taskId", "memberId");

-- CreateIndex
CREATE INDEX "TaskParticipationArchive_taskId_memberId_idx" ON "TaskParticipationArchive"("taskId", "memberId");

-- CreateIndex
CREATE INDEX "TaskParticipationArchive_currentTaskId_idx" ON "TaskParticipationArchive"("currentTaskId");

-- CreateIndex
CREATE INDEX "TaskParticipationArchive_userId_completedAt_idx" ON "TaskParticipationArchive"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "TaskViewer_userId_idx" ON "TaskViewer"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskViewer_taskId_userId_key" ON "TaskViewer"("taskId", "userId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskFollower_taskId_userId_key" ON "TaskFollower"("taskId", "userId");

-- CreateIndex
CREATE INDEX "TaskComment_taskId_idx" ON "TaskComment"("taskId");

-- CreateIndex
CREATE INDEX "TaskComment_taskId_createdAt_idx" ON "TaskComment"("taskId", "createdAt");

-- CreateIndex
CREATE INDEX "TaskCommentReaction_commentId_idx" ON "TaskCommentReaction"("commentId");

-- CreateIndex
CREATE UNIQUE INDEX "TaskCommentReaction_commentId_userId_emoji_key" ON "TaskCommentReaction"("commentId", "userId", "emoji");

-- CreateIndex
CREATE UNIQUE INDEX "ClientBrand_clientId_key" ON "ClientBrand"("clientId");

-- CreateIndex
CREATE INDEX "ClientBrandFile_brandId_deletedAt_idx" ON "ClientBrandFile"("brandId", "deletedAt");

-- CreateIndex
CREATE INDEX "ClientFile_clientId_deletedAt_createdAt_idx" ON "ClientFile"("clientId", "deletedAt", "createdAt");

-- CreateIndex
CREATE INDEX "ClientAnnouncement_clientId_createdAt_idx" ON "ClientAnnouncement"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "BriaMemorySource_status_deletedAt_indexedAt_idx" ON "BriaMemorySource"("status", "deletedAt", "indexedAt");

-- CreateIndex
CREATE INDEX "BriaMemorySource_clientId_deletedAt_idx" ON "BriaMemorySource"("clientId", "deletedAt");

-- CreateIndex
CREATE INDEX "BriaMemorySource_sourceKind_sourceUpdatedAt_idx" ON "BriaMemorySource"("sourceKind", "sourceUpdatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BriaMemorySource_sourceKind_sourceRecordId_key" ON "BriaMemorySource"("sourceKind", "sourceRecordId");

-- CreateIndex
CREATE INDEX "BriaMemoryChunk_sourceId_section_idx" ON "BriaMemoryChunk"("sourceId", "section");

-- CreateIndex
CREATE UNIQUE INDEX "BriaMemoryChunk_sourceId_position_key" ON "BriaMemoryChunk"("sourceId", "position");

-- CreateIndex
CREATE UNIQUE INDEX "BriaObserverSignal_dedupeKey_key" ON "BriaObserverSignal"("dedupeKey");

-- CreateIndex
CREATE INDEX "BriaObserverSignal_status_severity_lastDetectedAt_idx" ON "BriaObserverSignal"("status", "severity", "lastDetectedAt");

-- CreateIndex
CREATE INDEX "BriaObserverSignal_detectorKey_status_idx" ON "BriaObserverSignal"("detectorKey", "status");

-- CreateIndex
CREATE INDEX "BriaObserverSignal_sourceKind_sourceRecordId_idx" ON "BriaObserverSignal"("sourceKind", "sourceRecordId");

-- CreateIndex
CREATE INDEX "BriaObserverSignal_clientId_status_idx" ON "BriaObserverSignal"("clientId", "status");

-- CreateIndex
CREATE INDEX "BriaObserverDetectorState_lastScannedAt_idx" ON "BriaObserverDetectorState"("lastScannedAt");

-- CreateIndex
CREATE INDEX "FlowMessage_clientId_createdAt_idx" ON "FlowMessage"("clientId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "GlobalAnnouncement_requestId_key" ON "GlobalAnnouncement"("requestId");

-- CreateIndex
CREATE INDEX "GlobalAnnouncement_authorId_createdAt_idx" ON "GlobalAnnouncement"("authorId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnnouncementFile_storageKey_key" ON "AnnouncementFile"("storageKey");

-- CreateIndex
CREATE INDEX "AnnouncementFile_scope_announcementId_idx" ON "AnnouncementFile"("scope", "announcementId");

-- CreateIndex
CREATE INDEX "AnnouncementFile_createdAt_idx" ON "AnnouncementFile"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "QuotationFile_storageKey_key" ON "QuotationFile"("storageKey");

-- CreateIndex
CREATE INDEX "QuotationFile_quotationId_idx" ON "QuotationFile"("quotationId");

-- CreateIndex
CREATE INDEX "QuotationFile_createdAt_idx" ON "QuotationFile"("createdAt");

-- CreateIndex
CREATE INDEX "AnnouncementDelivery_userId_createdAt_idx" ON "AnnouncementDelivery"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "AnnouncementDelivery_announcementId_userId_key" ON "AnnouncementDelivery"("announcementId", "userId");

-- CreateIndex
CREATE INDEX "AnnouncementEvent_announcementId_createdAt_idx" ON "AnnouncementEvent"("announcementId", "createdAt");

-- CreateIndex
CREATE INDEX "AnnouncementEvent_actorId_idx" ON "AnnouncementEvent"("actorId");

-- CreateIndex
CREATE INDEX "FinancialImportBatch_year_idx" ON "FinancialImportBatch"("year");

-- CreateIndex
CREATE INDEX "FinancialImportBatch_status_idx" ON "FinancialImportBatch"("status");

-- CreateIndex
CREATE INDEX "FinancialImportBatch_importedById_idx" ON "FinancialImportBatch"("importedById");

-- CreateIndex
CREATE INDEX "FinancialRecord_date_idx" ON "FinancialRecord"("date");

-- CreateIndex
CREATE INDEX "FinancialRecord_year_month_idx" ON "FinancialRecord"("year", "month");

-- CreateIndex
CREATE INDEX "FinancialRecord_category_idx" ON "FinancialRecord"("category");

-- CreateIndex
CREATE INDEX "FinancialRecord_type_idx" ON "FinancialRecord"("type");

-- CreateIndex
CREATE INDEX "FinancialRecord_scenario_status_year_month_idx" ON "FinancialRecord"("scenario", "status", "year", "month");

-- CreateIndex
CREATE INDEX "FinancialRecord_accountId_date_idx" ON "FinancialRecord"("accountId", "date");

-- CreateIndex
CREATE INDEX "FinancialRecord_createdById_createdAt_idx" ON "FinancialRecord"("createdById", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialRecord_userId_year_month_idx" ON "FinancialRecord"("userId", "year", "month");

-- CreateIndex
CREATE INDEX "FinancialRecord_section_idx" ON "FinancialRecord"("section");

-- CreateIndex
CREATE INDEX "FinancialRecord_clientId_year_month_idx" ON "FinancialRecord"("clientId", "year", "month");

-- CreateIndex
CREATE INDEX "FinancialRecord_importBatchId_idx" ON "FinancialRecord"("importBatchId");

-- CreateIndex
CREATE INDEX "FinancialRecordAllocation_recordId_sortOrder_idx" ON "FinancialRecordAllocation"("recordId", "sortOrder");

-- CreateIndex
CREATE INDEX "FinancialRecordAllocation_category_idx" ON "FinancialRecordAllocation"("category");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialRecordDocument_storageKey_key" ON "FinancialRecordDocument"("storageKey");

-- CreateIndex
CREATE INDEX "FinancialRecordDocument_recordId_uploadedAt_idx" ON "FinancialRecordDocument"("recordId", "uploadedAt");

-- CreateIndex
CREATE INDEX "FinancialAccount_type_isActive_idx" ON "FinancialAccount"("type", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialAccount_name_currency_key" ON "FinancialAccount"("name", "currency");

-- CreateIndex
CREATE UNIQUE INDEX "ThirdParty_clientId_key" ON "ThirdParty"("clientId");

-- CreateIndex
CREATE INDEX "ThirdParty_kind_isActive_idx" ON "ThirdParty"("kind", "isActive");

-- CreateIndex
CREATE INDEX "ThirdParty_name_idx" ON "ThirdParty"("name");

-- CreateIndex
CREATE INDEX "ThirdParty_teamMemberId_idx" ON "ThirdParty"("teamMemberId");

-- CreateIndex
CREATE INDEX "AccountsPayable_thirdPartyId_idx" ON "AccountsPayable"("thirdPartyId");

-- CreateIndex
CREATE INDEX "AccountsPayable_status_dueDate_idx" ON "AccountsPayable"("status", "dueDate");

-- CreateIndex
CREATE INDEX "AccountsPayable_year_month_idx" ON "AccountsPayable"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "PayablePayment_offsetReceivablePaymentId_key" ON "PayablePayment"("offsetReceivablePaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PayablePayment_offsetRequestId_key" ON "PayablePayment"("offsetRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "PayablePayment_financialRecordId_key" ON "PayablePayment"("financialRecordId");

-- CreateIndex
CREATE INDEX "PayablePayment_payableId_paidAt_idx" ON "PayablePayment"("payableId", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "AccountsPayableDocument_storageKey_key" ON "AccountsPayableDocument"("storageKey");

-- CreateIndex
CREATE INDEX "AccountsPayableDocument_payableId_uploadedAt_idx" ON "AccountsPayableDocument"("payableId", "uploadedAt");

-- CreateIndex
CREATE INDEX "BankStatementImport_accountId_periodStart_periodEnd_idx" ON "BankStatementImport"("accountId", "periodStart", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "BankStatementImport_accountId_sourceHash_key" ON "BankStatementImport"("accountId", "sourceHash");

-- CreateIndex
CREATE INDEX "BankTransaction_accountId_postedAt_idx" ON "BankTransaction"("accountId", "postedAt");

-- CreateIndex
CREATE INDEX "BankTransaction_status_postedAt_idx" ON "BankTransaction"("status", "postedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BankTransaction_accountId_fingerprint_key" ON "BankTransaction"("accountId", "fingerprint");

-- CreateIndex
CREATE INDEX "BankReconciliationMatch_status_createdAt_idx" ON "BankReconciliationMatch"("status", "createdAt");

-- CreateIndex
CREATE INDEX "BankReconciliationMatch_financialRecordId_idx" ON "BankReconciliationMatch"("financialRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "BankReconciliationMatch_bankTransactionId_financialRecordId_key" ON "BankReconciliationMatch"("bankTransactionId", "financialRecordId");

-- CreateIndex
CREATE INDEX "FinancialPeriod_status_year_month_idx" ON "FinancialPeriod"("status", "year", "month");

-- CreateIndex
CREATE INDEX "FinancialPeriod_closedById_idx" ON "FinancialPeriod"("closedById");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialPeriod_year_month_key" ON "FinancialPeriod"("year", "month");

-- CreateIndex
CREATE INDEX "FinancialAuditEvent_entityType_entityId_createdAt_idx" ON "FinancialAuditEvent"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialAuditEvent_actorId_createdAt_idx" ON "FinancialAuditEvent"("actorId", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialAuditEvent_action_createdAt_idx" ON "FinancialAuditEvent"("action", "createdAt");

-- CreateIndex
CREATE INDEX "FinancialMonthlySummary_year_month_idx" ON "FinancialMonthlySummary"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialMonthlySummary_year_month_importBatchId_key" ON "FinancialMonthlySummary"("year", "month", "importBatchId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPosition_title_key" ON "PayrollPosition"("title");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialCollaborator_normalizedName_key" ON "FinancialCollaborator"("normalizedName");

-- CreateIndex
CREATE INDEX "FinancialCollaborator_userId_idx" ON "FinancialCollaborator"("userId");

-- CreateIndex
CREATE INDEX "FinancialCollaborator_isActive_idx" ON "FinancialCollaborator"("isActive");

-- CreateIndex
CREATE INDEX "FinancialCollaborator_thirdPartyId_idx" ON "FinancialCollaborator"("thirdPartyId");

-- CreateIndex
CREATE INDEX "FinancialImportAlias_collaboratorId_idx" ON "FinancialImportAlias"("collaboratorId");

-- CreateIndex
CREATE UNIQUE INDEX "FinancialImportAlias_sourceType_normalizedLabel_key" ON "FinancialImportAlias"("sourceType", "normalizedLabel");

-- CreateIndex
CREATE INDEX "PayrollContract_userId_idx" ON "PayrollContract"("userId");

-- CreateIndex
CREATE INDEX "PayrollContract_collaboratorId_idx" ON "PayrollContract"("collaboratorId");

-- CreateIndex
CREATE INDEX "PayrollContract_positionId_idx" ON "PayrollContract"("positionId");

-- CreateIndex
CREATE INDEX "PayrollContract_importBatchId_idx" ON "PayrollContract"("importBatchId");

-- CreateIndex
CREATE INDEX "PayrollContract_startDate_endDate_idx" ON "PayrollContract"("startDate", "endDate");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollTransaction_creationRequestId_key" ON "PayrollTransaction"("creationRequestId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollTransaction_financialRecordId_key" ON "PayrollTransaction"("financialRecordId");

-- CreateIndex
CREATE INDEX "PayrollTransaction_contractId_idx" ON "PayrollTransaction"("contractId");

-- CreateIndex
CREATE INDEX "PayrollTransaction_year_month_idx" ON "PayrollTransaction"("year", "month");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollTransaction_contractId_month_year_periodKey_key" ON "PayrollTransaction"("contractId", "month", "year", "periodKey");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollPayment_financialRecordId_key" ON "PayrollPayment"("financialRecordId");

-- CreateIndex
CREATE INDEX "PayrollPayment_transactionId_paidAt_idx" ON "PayrollPayment"("transactionId", "paidAt");

-- CreateIndex
CREATE INDEX "PayrollPayment_accountId_paidAt_idx" ON "PayrollPayment"("accountId", "paidAt");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollAdjustment_receivablePaymentId_key" ON "PayrollAdjustment"("receivablePaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "PayrollAdjustment_requestId_key" ON "PayrollAdjustment"("requestId");

-- CreateIndex
CREATE INDEX "PayrollAdjustment_transactionId_idx" ON "PayrollAdjustment"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountsReceivable_barterPaymentId_key" ON "AccountsReceivable"("barterPaymentId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountsReceivable_loanRecordId_key" ON "AccountsReceivable"("loanRecordId");

-- CreateIndex
CREATE UNIQUE INDEX "AccountsReceivable_number_key" ON "AccountsReceivable"("number");

-- CreateIndex
CREATE INDEX "AccountsReceivable_loanCollaboratorId_idx" ON "AccountsReceivable"("loanCollaboratorId");

-- CreateIndex
CREATE INDEX "AccountsReceivable_thirdPartyId_idx" ON "AccountsReceivable"("thirdPartyId");

-- CreateIndex
CREATE INDEX "AccountsReceivable_beneficiaryThirdPartyId_idx" ON "AccountsReceivable"("beneficiaryThirdPartyId");

-- CreateIndex
CREATE INDEX "AccountsReceivable_clientId_idx" ON "AccountsReceivable"("clientId");

-- CreateIndex
CREATE INDEX "AccountsReceivable_period_idx" ON "AccountsReceivable"("period");

-- CreateIndex
CREATE INDEX "AccountsReceivable_year_month_idx" ON "AccountsReceivable"("year", "month");

-- CreateIndex
CREATE INDEX "AccountsReceivable_status_idx" ON "AccountsReceivable"("status");

-- CreateIndex
CREATE INDEX "AccountsReceivable_status_dueDate_idx" ON "AccountsReceivable"("status", "dueDate");

-- CreateIndex
CREATE INDEX "AccountsReceivable_origin_year_month_idx" ON "AccountsReceivable"("origin", "year", "month");

-- CreateIndex
CREATE INDEX "AccountsReceivable_clientId_year_month_idx" ON "AccountsReceivable"("clientId", "year", "month");

-- CreateIndex
CREATE INDEX "AccountsReceivable_importBatchId_idx" ON "AccountsReceivable"("importBatchId");

-- CreateIndex
CREATE INDEX "AccountsReceivable_number_idx" ON "AccountsReceivable"("number");

-- CreateIndex
CREATE INDEX "AccountsReceivable_kind_idx" ON "AccountsReceivable"("kind");

-- CreateIndex
CREATE INDEX "ReceivableItem_receivableId_sortOrder_idx" ON "ReceivableItem"("receivableId", "sortOrder");

-- CreateIndex
CREATE UNIQUE INDEX "ReceivablePayment_financialRecordId_key" ON "ReceivablePayment"("financialRecordId");

-- CreateIndex
CREATE INDEX "ReceivablePayment_receivableId_paidAt_idx" ON "ReceivablePayment"("receivableId", "paidAt");

-- CreateIndex
CREATE INDEX "ReceivablePayment_accountId_paidAt_idx" ON "ReceivablePayment"("accountId", "paidAt");

-- CreateIndex
CREATE INDEX "ReceivablePayment_createdById_createdAt_idx" ON "ReceivablePayment"("createdById", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "ReceivablePaymentDocument_storageKey_key" ON "ReceivablePaymentDocument"("storageKey");

-- CreateIndex
CREATE INDEX "ReceivablePaymentDocument_paymentId_uploadedAt_idx" ON "ReceivablePaymentDocument"("paymentId", "uploadedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ServiceCatalog_name_key" ON "ServiceCatalog"("name");

-- CreateIndex
CREATE INDEX "ServiceCatalog_category_idx" ON "ServiceCatalog"("category");

-- CreateIndex
CREATE UNIQUE INDEX "Quotation_uuid_slug_key" ON "Quotation"("uuid_slug");

-- CreateIndex
CREATE INDEX "Quotation_lead_idx" ON "Quotation"("lead_id");

-- CreateIndex
CREATE UNIQUE INDEX "CrmLead_legacyCode_key" ON "CrmLead"("legacyCode");

-- CreateIndex
CREATE INDEX "CrmLead_stage_idx" ON "CrmLead"("stage", "archivedAt");

-- CreateIndex
CREATE INDEX "CrmLead_followup_idx" ON "CrmLead"("ownerId", "nextFollowUpAt");

-- CreateIndex
CREATE INDEX "CrmLead_origin_idx" ON "CrmLead"("origin");

-- CreateIndex
CREATE INDEX "CrmLead_company_idx" ON "CrmLead"("companyKey");

-- CreateIndex
CREATE INDEX "CrmLead_entered_idx" ON "CrmLead"("enteredAt");

-- CreateIndex
CREATE INDEX "CrmFollowUpAlert_lead_idx" ON "CrmFollowUpAlert"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmFollowUpAlert_leadId_cycleStart_step_key" ON "CrmFollowUpAlert"("leadId", "cycleStart", "step");

-- CreateIndex
CREATE INDEX "CollectionAlert_subject_idx" ON "CollectionAlert"("subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionAlert_subjectId_cycle_step_key" ON "CollectionAlert"("subjectId", "cycle", "step");

-- CreateIndex
CREATE UNIQUE INDEX "CollectionActivity_noticeId_key" ON "CollectionActivity"("noticeId");

-- CreateIndex
CREATE INDEX "CollectionActivity_client_idx" ON "CollectionActivity"("clientId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectFormalization_quotationId_key" ON "ProjectFormalization"("quotationId");

-- CreateIndex
CREATE INDEX "ProjectFormalization_status_idx" ON "ProjectFormalization"("status");

-- CreateIndex
CREATE INDEX "ProjectFormalization_client_idx" ON "ProjectFormalization"("clientId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectOperation_formalizationId_key" ON "ProjectOperation"("formalizationId");

-- CreateIndex
CREATE INDEX "ProjectOperation_client_created_idx" ON "ProjectOperation"("clientId", "createdAt");

-- CreateIndex
CREATE INDEX "ProjectOperation_manager_idx" ON "ProjectOperation"("projectManagerId");

-- CreateIndex
CREATE UNIQUE INDEX "ProjectFormalizationDocument_storageKey_key" ON "ProjectFormalizationDocument"("storageKey");

-- CreateIndex
CREATE INDEX "ProjectFormalizationDocument_formalization_idx" ON "ProjectFormalizationDocument"("formalizationId", "uploadedAt");

-- CreateIndex
CREATE INDEX "ContractCycleAlert_contract_idx" ON "ContractCycleAlert"("contractId");

-- CreateIndex
CREATE UNIQUE INDEX "ContractCycleAlert_contractId_cycleKey_step_key" ON "ContractCycleAlert"("contractId", "cycleKey", "step");

-- CreateIndex
CREATE INDEX "CrmActivity_lead_idx" ON "CrmActivity"("leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmActivity_author_idx" ON "CrmActivity"("authorId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmActivity_authorId_requestId_key" ON "CrmActivity"("authorId", "requestId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmWhatsAppContact_waId_key" ON "CrmWhatsAppContact"("waId");

-- CreateIndex
CREATE INDEX "CrmWhatsAppContact_phone_idx" ON "CrmWhatsAppContact"("phoneKey");

-- CreateIndex
CREATE INDEX "CrmWhatsAppContact_lead_idx" ON "CrmWhatsAppContact"("leadId");

-- CreateIndex
CREATE UNIQUE INDEX "CrmWhatsAppMessage_metaMessageId_key" ON "CrmWhatsAppMessage"("metaMessageId");

-- CreateIndex
CREATE INDEX "CrmWhatsAppMessage_lead_idx" ON "CrmWhatsAppMessage"("leadId", "occurredAt");

-- CreateIndex
CREATE INDEX "CrmWhatsAppMessage_contact_idx" ON "CrmWhatsAppMessage"("contactId", "occurredAt");

-- CreateIndex
CREATE UNIQUE INDEX "CrmRequest_leadId_key" ON "CrmRequest"("leadId");

-- CreateIndex
CREATE INDEX "MetricReport_clientId_startDate_endDate_idx" ON "MetricReport"("clientId", "startDate", "endDate");

-- CreateIndex
CREATE INDEX "MetricReport_status_createdAt_idx" ON "MetricReport"("status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MetricReportSource_sourceId_key" ON "MetricReportSource"("sourceId");

-- CreateIndex
CREATE INDEX "MetricReportSource_reportId_idx" ON "MetricReportSource"("reportId");

-- CreateIndex
CREATE INDEX "TaskChangeEvent_taskId_occurredAt_idx" ON "TaskChangeEvent"("taskId", "occurredAt");

-- AddForeignKey
ALTER TABLE "AiGovernanceSystem" ADD CONSTRAINT "AiGovernanceSystem_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceRisk" ADD CONSTRAINT "AiGovernanceRisk_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceRisk" ADD CONSTRAINT "AiGovernanceRisk_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceRisk" ADD CONSTRAINT "AiGovernanceRisk_systemId_fkey" FOREIGN KEY ("systemId") REFERENCES "AiGovernanceSystem"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceAuthorization" ADD CONSTRAINT "AiGovernanceAuthorization_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceAuthorization" ADD CONSTRAINT "AiGovernanceAuthorization_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceAuthorization" ADD CONSTRAINT "AiGovernanceAuthorization_systemId_fkey" FOREIGN KEY ("systemId") REFERENCES "AiGovernanceSystem"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceAuthorization" ADD CONSTRAINT "AiGovernanceAuthorization_riskId_fkey" FOREIGN KEY ("riskId") REFERENCES "AiGovernanceRisk"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceIncident" ADD CONSTRAINT "AiGovernanceIncident_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceIncident" ADD CONSTRAINT "AiGovernanceIncident_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceClientPolicy" ADD CONSTRAINT "AiGovernanceClientPolicy_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "AiGovernanceEvent" ADD CONSTRAINT "AiGovernanceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "UserGuideProgress" ADD CONSTRAINT "UserGuideProgress_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecognitionAward" ADD CONSTRAINT "RecognitionAward_recipientId_fkey" FOREIGN KEY ("recipientId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecognitionDebtState" ADD CONSTRAINT "RecognitionDebtState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolder" ADD CONSTRAINT "DriveFolder_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "DriveFolder"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolderProtection" ADD CONSTRAINT "DriveFolderProtection_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "DriveFolder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFolderUnlock" ADD CONSTRAINT "DriveFolderUnlock_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "DriveFolderProtection"("folderId") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DriveFile" ADD CONSTRAINT "DriveFile_folderId_fkey" FOREIGN KEY ("folderId") REFERENCES "DriveFolder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PasswordResetCode" ADD CONSTRAINT "PasswordResetCode_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserNote" ADD CONSTRAINT "UserNote_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportantNotice" ADD CONSTRAINT "ImportantNotice_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PushSubscription" ADD CONSTRAINT "PushSubscription_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalTraceEvent" ADD CONSTRAINT "OperationalTraceEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalTraceEvent" ADD CONSTRAINT "OperationalTraceEvent_subjectUserId_fkey" FOREIGN KEY ("subjectUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneralChatMessage" ADD CONSTRAINT "GeneralChatMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneralChatMessage" ADD CONSTRAINT "GeneralChatMessage_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "TeamChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeneralChatMessage" ADD CONSTRAINT "GeneralChatMessage_replyToId_fkey" FOREIGN KEY ("replyToId") REFERENCES "GeneralChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatChannel" ADD CONSTRAINT "TeamChatChannel_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatMember" ADD CONSTRAINT "TeamChatMember_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "TeamChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatMember" ADD CONSTRAINT "TeamChatMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatUpload" ADD CONSTRAINT "TeamChatUpload_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatUpload" ADD CONSTRAINT "TeamChatUpload_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "TeamChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatAttachment" ADD CONSTRAINT "TeamChatAttachment_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GeneralChatMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatAttachment" ADD CONSTRAINT "TeamChatAttachment_uploadId_fkey" FOREIGN KEY ("uploadId") REFERENCES "TeamChatUpload"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatReaction" ADD CONSTRAINT "TeamChatReaction_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GeneralChatMessage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatReaction" ADD CONSTRAINT "TeamChatReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatEvent" ADD CONSTRAINT "TeamChatEvent_channelId_fkey" FOREIGN KEY ("channelId") REFERENCES "TeamChatChannel"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatEvent" ADD CONSTRAINT "TeamChatEvent_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "GeneralChatMessage"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatRequest" ADD CONSTRAINT "TeamChatRequest_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamChatPushDelivery" ADD CONSTRAINT "TeamChatPushDelivery_notificationId_fkey" FOREIGN KEY ("notificationId") REFERENCES "Notification"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Client" ADD CONSTRAINT "Client_projectManagerId_fkey" FOREIGN KEY ("projectManagerId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientContract" ADD CONSTRAINT "ClientContract_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientMonthlyReport" ADD CONSTRAINT "ClientMonthlyReport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientWorkAuthorization" ADD CONSTRAINT "ClientWorkAuthorization_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionDay" ADD CONSTRAINT "ProductionDay_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "OperationalEvent"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionDay" ADD CONSTRAINT "ProductionDay_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductionDay" ADD CONSTRAINT "ProductionDay_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSuspension" ADD CONSTRAINT "ClientSuspension_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExternalPlanSnapshot" ADD CONSTRAINT "ExternalPlanSnapshot_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientMonthlyClose" ADD CONSTRAINT "ClientMonthlyClose_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientObservation" ADD CONSTRAINT "ClientObservation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientHealth" ADD CONSTRAINT "ClientHealth_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Board" ADD CONSTRAINT "Board_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BoardItem" ADD CONSTRAINT "BoardItem_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "Board"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlan" ADD CONSTRAINT "ContentPlan_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlan" ADD CONSTRAINT "ContentPlan_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItem" ADD CONSTRAINT "ContentItem_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ContentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlanReview" ADD CONSTRAINT "ContentPlanReview_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ContentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlanReviewFinding" ADD CONSTRAINT "ContentPlanReviewFinding_planId_fkey" FOREIGN KEY ("planId") REFERENCES "ContentPlan"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlanReviewFinding" ADD CONSTRAINT "ContentPlanReviewFinding_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ContentItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentPlanReviewFinding" ADD CONSTRAINT "ContentPlanReviewFinding_lastReviewId_fkey" FOREIGN KEY ("lastReviewId") REFERENCES "ContentPlanReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItemDeliveryUpload" ADD CONSTRAINT "ContentItemDeliveryUpload_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "ContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ContentItemFinalAsset" ADD CONSTRAINT "ContentItemFinalAsset_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "ContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientSocialAccount" ADD CONSTRAINT "ClientSocialAccount_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientAdAccount" ADD CONSTRAINT "ClientAdAccount_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBudget" ADD CONSTRAINT "AdBudget_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBudget" ADD CONSTRAINT "AdBudget_responsibleId_fkey" FOREIGN KEY ("responsibleId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBudgetCycle" ADD CONSTRAINT "AdBudgetCycle_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "AdBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdSpendReading" ADD CONSTRAINT "AdSpendReading_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "AdBudgetCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdMetaCampaign" ADD CONSTRAINT "AdMetaCampaign_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "AdBudget"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdCampaign" ADD CONSTRAINT "AdCampaign_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "AdBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AdBudgetAlert" ADD CONSTRAINT "AdBudgetAlert_budgetId_fkey" FOREIGN KEY ("budgetId") REFERENCES "AdBudget"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPublication" ADD CONSTRAINT "SocialPublication_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "ContentItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SocialPublication" ADD CONSTRAINT "SocialPublication_socialAccountId_fkey" FOREIGN KEY ("socialAccountId") REFERENCES "ClientSocialAccount"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Integration" ADD CONSTRAINT "Integration_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEditorialCriterion" ADD CONSTRAINT "ClientEditorialCriterion_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEditorialCriterion" ADD CONSTRAINT "ClientEditorialCriterion_sourcePlanId_fkey" FOREIGN KEY ("sourcePlanId") REFERENCES "ContentPlan"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientEditorialCriterion" ADD CONSTRAINT "ClientEditorialCriterion_sourceFindingId_fkey" FOREIGN KEY ("sourceFindingId") REFERENCES "ContentPlanReviewFinding"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientCriterionDiscovery" ADD CONSTRAINT "ClientCriterionDiscovery_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TeamMember" ADD CONSTRAINT "TeamMember_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalEvent" ADD CONSTRAINT "OperationalEvent_googleConnectionId_fkey" FOREIGN KEY ("googleConnectionId") REFERENCES "GoogleCalendarConnection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OperationalEvent" ADD CONSTRAINT "OperationalEvent_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarEventLink" ADD CONSTRAINT "GoogleCalendarEventLink_operationalEventId_fkey" FOREIGN KEY ("operationalEventId") REFERENCES "OperationalEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarEventLink" ADD CONSTRAINT "GoogleCalendarEventLink_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "GoogleCalendarConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GoogleCalendarSyncChannel" ADD CONSTRAINT "GoogleCalendarSyncChannel_connectionId_fkey" FOREIGN KEY ("connectionId") REFERENCES "GoogleCalendarConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_contentItemId_fkey" FOREIGN KEY ("contentItemId") REFERENCES "ContentItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_creatorId_fkey" FOREIGN KEY ("creatorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCardOrder" ADD CONSTRAINT "TaskCardOrder_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskDeliverable" ADD CONSTRAINT "TaskDeliverable_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskWorkCycle" ADD CONSTRAINT "TaskWorkCycle_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskWorkSession" ADD CONSTRAINT "TaskWorkSession_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskWorkSession" ADD CONSTRAINT "TaskWorkSession_cycleId_fkey" FOREIGN KEY ("cycleId") REFERENCES "TaskWorkCycle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskAttachment" ADD CONSTRAINT "TaskAttachment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskAttachment" ADD CONSTRAINT "TaskAttachment_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TaskComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCollaborator" ADD CONSTRAINT "TaskCollaborator_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCollaborator" ADD CONSTRAINT "TaskCollaborator_memberId_fkey" FOREIGN KEY ("memberId") REFERENCES "TeamMember"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskParticipationArchive" ADD CONSTRAINT "TaskParticipationArchive_currentTaskId_fkey" FOREIGN KEY ("currentTaskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "TaskViewer" ADD CONSTRAINT "TaskViewer_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskViewer" ADD CONSTRAINT "TaskViewer_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskFollower" ADD CONSTRAINT "TaskFollower_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskFollower" ADD CONSTRAINT "TaskFollower_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskComment" ADD CONSTRAINT "TaskComment_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCommentReaction" ADD CONSTRAINT "TaskCommentReaction_commentId_fkey" FOREIGN KEY ("commentId") REFERENCES "TaskComment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskCommentReaction" ADD CONSTRAINT "TaskCommentReaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBrand" ADD CONSTRAINT "ClientBrand_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientBrandFile" ADD CONSTRAINT "ClientBrandFile_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "ClientBrand"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BrandAsset" ADD CONSTRAINT "BrandAsset_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientFile" ADD CONSTRAINT "ClientFile_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientLink" ADD CONSTRAINT "ClientLink_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientTask" ADD CONSTRAINT "ClientTask_assigneeId_fkey" FOREIGN KEY ("assigneeId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientTask" ADD CONSTRAINT "ClientTask_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ClientAnnouncement" ADD CONSTRAINT "ClientAnnouncement_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackRecord" ADD CONSTRAINT "FeedbackRecord_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FeedbackRecord" ADD CONSTRAINT "FeedbackRecord_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyContext" ADD CONSTRAINT "AgencyContext_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BriaMemorySource" ADD CONSTRAINT "BriaMemorySource_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BriaMemoryChunk" ADD CONSTRAINT "BriaMemoryChunk_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "BriaMemorySource"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlowMessage" ADD CONSTRAINT "FlowMessage_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "TeamMember"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FlowMessage" ADD CONSTRAINT "FlowMessage_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GlobalAnnouncement" ADD CONSTRAINT "GlobalAnnouncement_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "GlobalAnnouncement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementDelivery" ADD CONSTRAINT "AnnouncementDelivery_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementEvent" ADD CONSTRAINT "AnnouncementEvent_announcementId_fkey" FOREIGN KEY ("announcementId") REFERENCES "GlobalAnnouncement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AnnouncementEvent" ADD CONSTRAINT "AnnouncementEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AgencyIntegration" ADD CONSTRAINT "AgencyIntegration_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialImportBatch" ADD CONSTRAINT "FinancialImportBatch_importedById_fkey" FOREIGN KEY ("importedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecord" ADD CONSTRAINT "FinancialRecord_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "FinancialImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecordAllocation" ADD CONSTRAINT "FinancialRecordAllocation_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "FinancialRecord"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialRecordDocument" ADD CONSTRAINT "FinancialRecordDocument_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "FinancialRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThirdParty" ADD CONSTRAINT "ThirdParty_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "ThirdParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ThirdParty" ADD CONSTRAINT "ThirdParty_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsPayable" ADD CONSTRAINT "AccountsPayable_thirdPartyId_fkey" FOREIGN KEY ("thirdPartyId") REFERENCES "ThirdParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayablePayment" ADD CONSTRAINT "PayablePayment_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "AccountsPayable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayablePayment" ADD CONSTRAINT "PayablePayment_offsetReceivablePaymentId_fkey" FOREIGN KEY ("offsetReceivablePaymentId") REFERENCES "ReceivablePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayablePayment" ADD CONSTRAINT "PayablePayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayablePayment" ADD CONSTRAINT "PayablePayment_financialRecordId_fkey" FOREIGN KEY ("financialRecordId") REFERENCES "FinancialRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsPayableDocument" ADD CONSTRAINT "AccountsPayableDocument_payableId_fkey" FOREIGN KEY ("payableId") REFERENCES "AccountsPayable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankStatementImport" ADD CONSTRAINT "BankStatementImport_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_importId_fkey" FOREIGN KEY ("importId") REFERENCES "BankStatementImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankTransaction" ADD CONSTRAINT "BankTransaction_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliationMatch" ADD CONSTRAINT "BankReconciliationMatch_bankTransactionId_fkey" FOREIGN KEY ("bankTransactionId") REFERENCES "BankTransaction"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankReconciliationMatch" ADD CONSTRAINT "BankReconciliationMatch_financialRecordId_fkey" FOREIGN KEY ("financialRecordId") REFERENCES "FinancialRecord"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialPeriod" ADD CONSTRAINT "FinancialPeriod_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialAuditEvent" ADD CONSTRAINT "FinancialAuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialMonthlySummary" ADD CONSTRAINT "FinancialMonthlySummary_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "FinancialImportBatch"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialCollaborator" ADD CONSTRAINT "FinancialCollaborator_thirdPartyId_fkey" FOREIGN KEY ("thirdPartyId") REFERENCES "ThirdParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialCollaborator" ADD CONSTRAINT "FinancialCollaborator_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinancialImportAlias" ADD CONSTRAINT "FinancialImportAlias_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "FinancialCollaborator"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollContract" ADD CONSTRAINT "PayrollContract_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollContract" ADD CONSTRAINT "PayrollContract_collaboratorId_fkey" FOREIGN KEY ("collaboratorId") REFERENCES "FinancialCollaborator"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollContract" ADD CONSTRAINT "PayrollContract_positionId_fkey" FOREIGN KEY ("positionId") REFERENCES "PayrollPosition"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollContract" ADD CONSTRAINT "PayrollContract_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "FinancialImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollTransaction" ADD CONSTRAINT "PayrollTransaction_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollTransaction" ADD CONSTRAINT "PayrollTransaction_contractId_fkey" FOREIGN KEY ("contractId") REFERENCES "PayrollContract"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollTransaction" ADD CONSTRAINT "PayrollTransaction_financialRecordId_fkey" FOREIGN KEY ("financialRecordId") REFERENCES "FinancialRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollPayment" ADD CONSTRAINT "PayrollPayment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PayrollTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollPayment" ADD CONSTRAINT "PayrollPayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollPayment" ADD CONSTRAINT "PayrollPayment_financialRecordId_fkey" FOREIGN KEY ("financialRecordId") REFERENCES "FinancialRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "PayrollTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_receivablePaymentId_fkey" FOREIGN KEY ("receivablePaymentId") REFERENCES "ReceivablePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_thirdPartyId_fkey" FOREIGN KEY ("thirdPartyId") REFERENCES "ThirdParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_barterPaymentId_fkey" FOREIGN KEY ("barterPaymentId") REFERENCES "ReceivablePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_beneficiaryThirdPartyId_fkey" FOREIGN KEY ("beneficiaryThirdPartyId") REFERENCES "ThirdParty"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_loanCollaboratorId_fkey" FOREIGN KEY ("loanCollaboratorId") REFERENCES "FinancialCollaborator"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_loanRecordId_fkey" FOREIGN KEY ("loanRecordId") REFERENCES "FinancialRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccountsReceivable" ADD CONSTRAINT "AccountsReceivable_importBatchId_fkey" FOREIGN KEY ("importBatchId") REFERENCES "FinancialImportBatch"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivableItem" ADD CONSTRAINT "ReceivableItem_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "AccountsReceivable"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePayment" ADD CONSTRAINT "ReceivablePayment_receivableId_fkey" FOREIGN KEY ("receivableId") REFERENCES "AccountsReceivable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePayment" ADD CONSTRAINT "ReceivablePayment_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "FinancialAccount"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePayment" ADD CONSTRAINT "ReceivablePayment_financialRecordId_fkey" FOREIGN KEY ("financialRecordId") REFERENCES "FinancialRecord"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePayment" ADD CONSTRAINT "ReceivablePayment_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceivablePaymentDocument" ADD CONSTRAINT "ReceivablePaymentDocument_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "ReceivablePayment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Quotation" ADD CONSTRAINT "Quotation_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "CrmLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_quotationId_fkey" FOREIGN KEY ("quotationId") REFERENCES "Quotation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmLead" ADD CONSTRAINT "CrmLead_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmFollowUpAlert" ADD CONSTRAINT "CrmFollowUpAlert_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectOperation" ADD CONSTRAINT "ProjectOperation_formalizationId_fkey" FOREIGN KEY ("formalizationId") REFERENCES "ProjectFormalization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectOperation" ADD CONSTRAINT "ProjectOperation_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProjectOperation" ADD CONSTRAINT "ProjectOperation_projectManagerId_fkey" FOREIGN KEY ("projectManagerId") REFERENCES "TeamMember"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmActivity" ADD CONSTRAINT "CrmActivity_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmWhatsAppContact" ADD CONSTRAINT "CrmWhatsAppContact_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmWhatsAppMessage" ADD CONSTRAINT "CrmWhatsAppMessage_contactId_fkey" FOREIGN KEY ("contactId") REFERENCES "CrmWhatsAppContact"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmWhatsAppMessage" ADD CONSTRAINT "CrmWhatsAppMessage_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CrmRequest" ADD CONSTRAINT "CrmRequest_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "CrmLead"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricReport" ADD CONSTRAINT "MetricReport_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MetricReportSource" ADD CONSTRAINT "MetricReportSource_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "MetricReport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TaskChangeEvent" ADD CONSTRAINT "TaskChangeEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Create a partial unique index to prevent duplicate active ContentPlans per client/period
CREATE UNIQUE INDEX content_plan_active_unique_period
ON "ContentPlan" ("clientId", "month", "year")
WHERE "deletedAt" IS NULL;
