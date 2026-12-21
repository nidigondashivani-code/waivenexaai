-- Create voice_call_usages table for per-minute AI voice call credit tracking
CREATE TABLE IF NOT EXISTS "voice_call_usages" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "organizationId" UUID NOT NULL,
  "userId" UUID,
  "agentId" UUID,
  "callId" UUID,
  "durationMinutes" INTEGER NOT NULL DEFAULT 0,
  "creditsUsed" INTEGER NOT NULL DEFAULT 0,
  "startTime" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "endTime" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "voice_call_usages_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "voice_call_usages_organizationId_createdAt_idx"
  ON "voice_call_usages" ("organizationId", "createdAt");
