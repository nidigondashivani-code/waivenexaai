-- Voice Platform: provider voice labels and generated-audio metadata (one row per synthesis: TTS, stream, preview, test).

-- AlterTable: raw provider labels on library voices
ALTER TABLE "voices" ADD COLUMN "labels" JSONB NOT NULL DEFAULT '{}';

-- CreateEnum
CREATE TYPE "VoiceGenerationStatus" AS ENUM ('SUCCEEDED', 'FAILED', 'CANCELLED');

-- CreateTable
CREATE TABLE "voice_generations" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "userId" UUID,
    "agentId" UUID,
    "providerId" UUID,
    "providerKey" "VoiceProviderKey" NOT NULL,
    "voiceId" UUID,
    "providerVoiceId" TEXT NOT NULL,
    "voiceName" TEXT NOT NULL DEFAULT '',
    "profileId" UUID,
    "kind" "VoiceUsageKind" NOT NULL,
    "status" "VoiceGenerationStatus" NOT NULL DEFAULT 'SUCCEEDED',
    "errorCode" TEXT,
    "model" TEXT NOT NULL DEFAULT '',
    "outputFormat" TEXT NOT NULL DEFAULT '',
    "contentType" TEXT NOT NULL DEFAULT 'audio/mpeg',
    "characters" INTEGER NOT NULL DEFAULT 0,
    "durationSec" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "sizeBytes" INTEGER NOT NULL DEFAULT 0,
    "latencyMs" INTEGER NOT NULL DEFAULT 0,
    "totalMs" INTEGER NOT NULL DEFAULT 0,
    "streamed" BOOLEAN NOT NULL DEFAULT false,
    "retries" INTEGER NOT NULL DEFAULT 0,
    "cost" DECIMAL(12,6) NOT NULL DEFAULT 0,
    "textSha256" TEXT NOT NULL DEFAULT '',
    "storage" TEXT NOT NULL DEFAULT 'none',
    "storageKey" TEXT,
    "providerRequestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_generations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voice_generations_organizationId_createdAt_idx" ON "voice_generations"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "voice_generations_organizationId_voiceId_idx" ON "voice_generations"("organizationId", "voiceId");

-- CreateIndex
CREATE INDEX "voice_generations_agentId_createdAt_idx" ON "voice_generations"("agentId", "createdAt");

-- AddForeignKey
ALTER TABLE "voice_generations" ADD CONSTRAINT "voice_generations_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_generations" ADD CONSTRAINT "voice_generations_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "voice_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_generations" ADD CONSTRAINT "voice_generations_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "voice_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep the table away from Supabase's Data API, like every other table (see 20261214000000_lock_down_data_api).
ALTER TABLE "voice_generations" ENABLE ROW LEVEL SECURITY;
