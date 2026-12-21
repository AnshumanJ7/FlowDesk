CREATE TYPE "ClassificationJobStatus" AS ENUM ('PENDING', 'PROCESSING', 'SUCCEEDED', 'FAILED');
CREATE TYPE "ClassificationReviewStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED', 'CORRECTED');
CREATE TYPE "ImpactLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "UrgencyLevel" AS ENUM ('LOW', 'MEDIUM', 'HIGH');
CREATE TYPE "SlaState" AS ENUM ('ON_TRACK', 'AT_RISK', 'BREACHED', 'PAUSED', 'COMPLETED');
ALTER TYPE "ActivityAction" ADD VALUE 'CLASSIFICATION_REVIEWED';
ALTER TYPE "ActivityAction" ADD VALUE 'SLA_AT_RISK';
ALTER TYPE "ActivityAction" ADD VALUE 'SLA_BREACHED';
ALTER TABLE "Ticket" ADD COLUMN "impact" "ImpactLevel", ADD COLUMN "urgency" "UrgencyLevel";
CREATE TABLE "ClassificationJob" (
  "id" TEXT NOT NULL, "ticketId" INTEGER NOT NULL, "status" "ClassificationJobStatus" NOT NULL DEFAULT 'PENDING',
  "attempts" INTEGER NOT NULL DEFAULT 0, "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "lockedAt" TIMESTAMP(3), "lastError" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ClassificationJob_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ClassificationResult" (
  "id" TEXT NOT NULL, "ticketId" INTEGER NOT NULL, "suggestedCategoryId" INTEGER, "model" TEXT,
  "summary" TEXT NOT NULL, "symptoms" JSONB NOT NULL, "extractedDetails" JSONB NOT NULL,
  "missingInformation" JSONB NOT NULL, "suggestedImpact" "ImpactLevel", "suggestedUrgency" "UrgencyLevel",
  "confidence" DOUBLE PRECISION NOT NULL, "humanReviewRecommended" BOOLEAN NOT NULL,
  "reviewStatus" "ClassificationReviewStatus" NOT NULL DEFAULT 'PENDING', "reviewedById" INTEGER,
  "reviewedAt" TIMESTAMP(3), "latencyMs" INTEGER, "inputTokens" INTEGER, "outputTokens" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "ClassificationResult_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "ClassificationEvaluation" (
  "id" TEXT NOT NULL, "classificationId" TEXT NOT NULL, "expectedCategoryId" INTEGER NOT NULL,
  "labelerId" INTEGER NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "ClassificationEvaluation_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SlaPolicy" (
  "id" SERIAL NOT NULL, "priority" "TicketPriority" NOT NULL, "firstResponseMinutes" INTEGER NOT NULL,
  "resolutionMinutes" INTEGER NOT NULL, "atRiskMinutes" INTEGER NOT NULL DEFAULT 60,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "SlaPolicy_pkey" PRIMARY KEY ("id")
);
CREATE TABLE "SlaRecord" (
  "id" TEXT NOT NULL, "ticketId" INTEGER NOT NULL, "state" "SlaState" NOT NULL DEFAULT 'ON_TRACK',
  "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "firstResponseDueAt" TIMESTAMP(3) NOT NULL,
  "resolutionDueAt" TIMESTAMP(3) NOT NULL, "firstRespondedAt" TIMESTAMP(3), "completedAt" TIMESTAMP(3),
  "pausedAt" TIMESTAMP(3), "pausedTotalSeconds" INTEGER NOT NULL DEFAULT 0, "firstResponseBreachedAt" TIMESTAMP(3),
  "resolutionBreachedAt" TIMESTAMP(3), "escalatedAt" TIMESTAMP(3), "priority" "TicketPriority" NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "SlaRecord_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "ClassificationJob_ticketId_key" ON "ClassificationJob"("ticketId");
CREATE INDEX "ClassificationJob_status_availableAt_idx" ON "ClassificationJob"("status", "availableAt");
CREATE INDEX "ClassificationResult_ticketId_createdAt_idx" ON "ClassificationResult"("ticketId", "createdAt");
CREATE INDEX "ClassificationResult_reviewStatus_confidence_idx" ON "ClassificationResult"("reviewStatus", "confidence");
CREATE UNIQUE INDEX "ClassificationEvaluation_classificationId_key" ON "ClassificationEvaluation"("classificationId");
CREATE INDEX "ClassificationEvaluation_expectedCategoryId_createdAt_idx" ON "ClassificationEvaluation"("expectedCategoryId", "createdAt");
CREATE UNIQUE INDEX "SlaPolicy_priority_key" ON "SlaPolicy"("priority");
CREATE UNIQUE INDEX "SlaRecord_ticketId_key" ON "SlaRecord"("ticketId");
CREATE INDEX "SlaRecord_state_firstResponseDueAt_idx" ON "SlaRecord"("state", "firstResponseDueAt");
CREATE INDEX "SlaRecord_state_resolutionDueAt_idx" ON "SlaRecord"("state", "resolutionDueAt");
ALTER TABLE "ClassificationJob" ADD CONSTRAINT "ClassificationJob_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassificationResult" ADD CONSTRAINT "ClassificationResult_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ClassificationEvaluation" ADD CONSTRAINT "ClassificationEvaluation_classificationId_fkey" FOREIGN KEY ("classificationId") REFERENCES "ClassificationResult"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SlaRecord" ADD CONSTRAINT "SlaRecord_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
