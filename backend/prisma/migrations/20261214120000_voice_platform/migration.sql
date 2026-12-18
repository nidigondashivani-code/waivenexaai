-- Voice Platform: providers, voices, profiles, clones, agents, knowledge, workflows, changer presets,
-- calls, sessions, transcripts, recordings, settings and usage analytics.

-- CreateEnum
CREATE TYPE "VoiceProviderKey" AS ENUM ('ELEVENLABS', 'AZURE', 'GOOGLE', 'POLLY', 'OPENAI', 'CARTESIA', 'DEEPGRAM', 'WAIVENEXA');

-- CreateEnum
CREATE TYPE "VoiceProviderStatus" AS ENUM ('CONNECTED', 'DEMO', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "VoiceGender" AS ENUM ('MALE', 'FEMALE', 'NEUTRAL');

-- CreateEnum
CREATE TYPE "VoiceAge" AS ENUM ('YOUNG', 'MIDDLE_AGED', 'OLD');

-- CreateEnum
CREATE TYPE "VoiceCategory" AS ENUM ('PREMADE', 'PROFESSIONAL', 'CLONED', 'GENERATED', 'COMMUNITY');

-- CreateEnum
CREATE TYPE "VoiceQuality" AS ENUM ('STANDARD', 'HIGH', 'STUDIO');

-- CreateEnum
CREATE TYPE "VoiceCloneStatus" AS ENUM ('PROCESSING', 'READY', 'FAILED');

-- CreateEnum
CREATE TYPE "VoiceCloneType" AS ENUM ('INSTANT', 'PROFESSIONAL');

-- CreateEnum
CREATE TYPE "VoiceVisibility" AS ENUM ('PRIVATE', 'TEAM', 'ORGANIZATION');

-- CreateEnum
CREATE TYPE "VoiceAgentStatus" AS ENUM ('DRAFT', 'TESTING', 'PUBLISHED', 'PAUSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "VoiceWorkflowStatus" AS ENUM ('ACTIVE', 'DRAFT', 'PAUSED');

-- CreateEnum
CREATE TYPE "VoiceKnowledgeType" AS ENUM ('KNOWLEDGE_BASE', 'DOCUMENT', 'FAQ', 'POLICY', 'DATABASE', 'API', 'WORKFLOW', 'RAG');

-- CreateEnum
CREATE TYPE "VoiceSyncStatus" AS ENUM ('SYNCED', 'SYNCING', 'ERROR', 'PENDING');

-- CreateEnum
CREATE TYPE "VoiceCallDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "VoiceCallStatus" AS ENUM ('SCHEDULED', 'QUEUED', 'RINGING', 'IN_PROGRESS', 'COMPLETED', 'MISSED', 'FAILED', 'VOICEMAIL', 'TRANSFERRED');

-- CreateEnum
CREATE TYPE "VoiceSessionStatus" AS ENUM ('ACTIVE', 'ENDED', 'ESCALATED');

-- CreateEnum
CREATE TYPE "VoiceSentiment" AS ENUM ('POSITIVE', 'NEUTRAL', 'NEGATIVE');

-- CreateEnum
CREATE TYPE "VoiceSpeaker" AS ENUM ('AGENT', 'CUSTOMER', 'SYSTEM');

-- CreateEnum
CREATE TYPE "VoiceUsageKind" AS ENUM ('TTS', 'STREAM', 'STT', 'CLONE', 'PREVIEW', 'TEST');

-- CreateEnum
CREATE TYPE "VoiceUsageGranularity" AS ENUM ('EVENT', 'HOUR', 'DAY');

-- CreateTable
CREATE TABLE "voice_providers" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "key" "VoiceProviderKey" NOT NULL,
    "name" TEXT NOT NULL,
    "status" "VoiceProviderStatus" NOT NULL DEFAULT 'DEMO',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "apiKeyEncrypted" TEXT,
    "apiKeyLast4" TEXT,
    "apiKeyUpdatedAt" TIMESTAMP(3),
    "baseUrl" TEXT NOT NULL,
    "region" TEXT,
    "model" TEXT NOT NULL,
    "streamingModel" TEXT NOT NULL,
    "sttModel" TEXT NOT NULL,
    "outputFormat" TEXT NOT NULL,
    "timeoutMs" INTEGER NOT NULL DEFAULT 30000,
    "capabilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "costPer1kChars" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "costPerSttMinute" DECIMAL(10,4) NOT NULL DEFAULT 0,
    "healthStatus" TEXT NOT NULL DEFAULT 'unknown',
    "healthMessage" TEXT,
    "latencyMs" INTEGER,
    "lastHealthCheckAt" TIMESTAMP(3),
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_providers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voices" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "providerVoiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL,
    "languages" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "gender" "VoiceGender" NOT NULL DEFAULT 'NEUTRAL',
    "age" "VoiceAge" NOT NULL DEFAULT 'MIDDLE_AGED',
    "accent" TEXT NOT NULL DEFAULT '',
    "emotions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "speakingStyle" TEXT NOT NULL DEFAULT '',
    "category" "VoiceCategory" NOT NULL DEFAULT 'PREMADE',
    "quality" "VoiceQuality" NOT NULL DEFAULT 'HIGH',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "previewText" TEXT NOT NULL DEFAULT '',
    "previewUrl" TEXT,
    "synced" BOOLEAN NOT NULL DEFAULT false,
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voices_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_favorites" (
    "voiceId" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_favorites_pkey" PRIMARY KEY ("voiceId","userId")
);

-- CreateTable
CREATE TABLE "voice_profiles" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "voiceId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "language" TEXT NOT NULL,
    "accent" TEXT NOT NULL DEFAULT '',
    "settings" JSONB NOT NULL,
    "pronunciation" JSONB NOT NULL DEFAULT '[]',
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_clones" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "providerId" UUID NOT NULL,
    "voiceId" UUID,
    "providerVoiceId" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "type" "VoiceCloneType" NOT NULL DEFAULT 'INSTANT',
    "status" "VoiceCloneStatus" NOT NULL DEFAULT 'PROCESSING',
    "progress" INTEGER NOT NULL DEFAULT 0,
    "stage" TEXT NOT NULL DEFAULT '',
    "samples" JSONB NOT NULL DEFAULT '[]',
    "detectedLanguage" TEXT,
    "qualityScore" INTEGER,
    "qualityNotes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "consentSpeakerName" TEXT NOT NULL,
    "consentConfirmedById" UUID,
    "consentConfirmedAt" TIMESTAMP(3),
    "visibility" "VoiceVisibility" NOT NULL DEFAULT 'PRIVATE',
    "sharedUserIds" UUID[] DEFAULT ARRAY[]::UUID[],
    "error" TEXT,
    "createdById" UUID,
    "readyAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_clones_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_agents" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "departmentId" UUID,
    "voiceProfileId" UUID,
    "workflowId" UUID,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "avatar" JSONB NOT NULL,
    "role" TEXT NOT NULL DEFAULT '',
    "template" TEXT NOT NULL DEFAULT 'custom',
    "businessCategory" TEXT NOT NULL DEFAULT '',
    "personality" JSONB NOT NULL,
    "languages" JSONB NOT NULL,
    "knowledge" JSONB NOT NULL,
    "memory" JSONB NOT NULL,
    "workflowConfig" JSONB NOT NULL,
    "deployment" JSONB NOT NULL,
    "tests" JSONB NOT NULL DEFAULT '[]',
    "status" "VoiceAgentStatus" NOT NULL DEFAULT 'DRAFT',
    "wizardStep" INTEGER NOT NULL DEFAULT 1,
    "version" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMP(3),
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_agents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_knowledge_sources" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "VoiceKnowledgeType" NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "VoiceSyncStatus" NOT NULL DEFAULT 'PENDING',
    "itemCount" INTEGER NOT NULL DEFAULT 0,
    "config" JSONB NOT NULL DEFAULT '{}',
    "lastSyncedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_knowledge_sources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_agent_knowledge" (
    "agentId" UUID NOT NULL,
    "sourceId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_agent_knowledge_pkey" PRIMARY KEY ("agentId","sourceId")
);

-- CreateTable
CREATE TABLE "voice_workflows" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "status" "VoiceWorkflowStatus" NOT NULL DEFAULT 'DRAFT',
    "steps" JSONB NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_workflows_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_changer_presets" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "settings" JSONB NOT NULL,
    "targetVoiceId" UUID,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "createdById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_changer_presets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_calls" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "agentId" UUID,
    "direction" "VoiceCallDirection" NOT NULL,
    "status" "VoiceCallStatus" NOT NULL,
    "fromNumber" TEXT NOT NULL,
    "toNumber" TEXT NOT NULL,
    "customerName" TEXT NOT NULL DEFAULT '',
    "customerPhone" TEXT NOT NULL DEFAULT '',
    "queuedAt" TIMESTAMP(3),
    "startedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "scheduledAt" TIMESTAMP(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "waitSec" INTEGER NOT NULL DEFAULT 0,
    "outcome" TEXT,
    "transferredTo" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 1,
    "sentiment" "VoiceSentiment",
    "language" TEXT NOT NULL,
    "providerKey" "VoiceProviderKey" NOT NULL,
    "cost" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "carrierCallId" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_calls_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_sessions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "callId" UUID,
    "agentId" UUID,
    "channel" TEXT NOT NULL,
    "status" "VoiceSessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "customerName" TEXT NOT NULL DEFAULT '',
    "customerPhone" TEXT,
    "startedAt" TIMESTAMP(3) NOT NULL,
    "endedAt" TIMESTAMP(3),
    "durationSec" INTEGER NOT NULL DEFAULT 0,
    "language" TEXT NOT NULL,
    "sentiment" "VoiceSentiment" NOT NULL DEFAULT 'NEUTRAL',
    "sentimentScore" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "intents" JSONB NOT NULL DEFAULT '[]',
    "entities" JSONB NOT NULL DEFAULT '[]',
    "summary" TEXT NOT NULL DEFAULT '',
    "avgResponseMs" INTEGER NOT NULL DEFAULT 0,
    "escalated" BOOLEAN NOT NULL DEFAULT false,
    "escalationReason" TEXT,
    "decisions" JSONB NOT NULL DEFAULT '[]',
    "sentimentTimeline" JSONB NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_transcripts" (
    "id" UUID NOT NULL,
    "sessionId" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "speaker" "VoiceSpeaker" NOT NULL,
    "text" TEXT NOT NULL,
    "atMs" INTEGER NOT NULL,
    "durationMs" INTEGER NOT NULL DEFAULT 0,
    "sentiment" "VoiceSentiment",
    "intent" TEXT,
    "latencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_transcripts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_recordings" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "callId" UUID,
    "sessionId" UUID,
    "storedFileId" UUID,
    "durationSec" INTEGER NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "format" TEXT NOT NULL DEFAULT 'mp3',
    "channels" TEXT NOT NULL DEFAULT 'mono',
    "redacted" BOOLEAN NOT NULL DEFAULT false,
    "retentionUntil" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_recordings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_settings" (
    "organizationId" UUID NOT NULL,
    "defaultProviderId" UUID,
    "defaultLanguage" TEXT NOT NULL DEFAULT 'en-US',
    "fallbackProviderId" UUID,
    "fallbackVoiceId" UUID,
    "recording" JSONB NOT NULL,
    "streaming" JSONB NOT NULL,
    "cache" JSONB NOT NULL,
    "pronunciation" JSONB NOT NULL DEFAULT '[]',
    "policies" JSONB NOT NULL,
    "callEngine" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "voice_settings_pkey" PRIMARY KEY ("organizationId")
);

-- CreateTable
CREATE TABLE "voice_analytics" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "providerId" UUID,
    "agentId" UUID,
    "kind" "VoiceUsageKind" NOT NULL,
    "granularity" "VoiceUsageGranularity" NOT NULL DEFAULT 'EVENT',
    "periodStart" TIMESTAMP(3) NOT NULL,
    "requests" INTEGER NOT NULL DEFAULT 1,
    "characters" INTEGER NOT NULL DEFAULT 0,
    "audioSeconds" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "latencyMsAvg" INTEGER NOT NULL DEFAULT 0,
    "latencyMsP95" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "errorCode" TEXT,
    "cost" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "voice_analytics_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voice_providers_organizationId_idx" ON "voice_providers"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "voice_providers_organizationId_key_key" ON "voice_providers"("organizationId", "key");

-- CreateIndex
CREATE INDEX "voices_organizationId_language_idx" ON "voices"("organizationId", "language");

-- CreateIndex
CREATE INDEX "voices_organizationId_category_idx" ON "voices"("organizationId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "voices_providerId_providerVoiceId_key" ON "voices"("providerId", "providerVoiceId");

-- CreateIndex
CREATE INDEX "voice_favorites_userId_idx" ON "voice_favorites"("userId");

-- CreateIndex
CREATE INDEX "voice_profiles_organizationId_idx" ON "voice_profiles"("organizationId");

-- CreateIndex
CREATE UNIQUE INDEX "voice_profiles_organizationId_name_key" ON "voice_profiles"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "voice_clones_voiceId_key" ON "voice_clones"("voiceId");

-- CreateIndex
CREATE INDEX "voice_clones_organizationId_status_idx" ON "voice_clones"("organizationId", "status");

-- CreateIndex
CREATE INDEX "voice_agents_organizationId_status_idx" ON "voice_agents"("organizationId", "status");

-- CreateIndex
CREATE INDEX "voice_knowledge_sources_organizationId_type_idx" ON "voice_knowledge_sources"("organizationId", "type");

-- CreateIndex
CREATE INDEX "voice_agent_knowledge_sourceId_idx" ON "voice_agent_knowledge"("sourceId");

-- CreateIndex
CREATE UNIQUE INDEX "voice_workflows_organizationId_name_key" ON "voice_workflows"("organizationId", "name");

-- CreateIndex
CREATE UNIQUE INDEX "voice_changer_presets_organizationId_name_key" ON "voice_changer_presets"("organizationId", "name");

-- CreateIndex
CREATE INDEX "voice_calls_organizationId_createdAt_idx" ON "voice_calls"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "voice_calls_organizationId_status_idx" ON "voice_calls"("organizationId", "status");

-- CreateIndex
CREATE INDEX "voice_calls_agentId_startedAt_idx" ON "voice_calls"("agentId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "voice_sessions_callId_key" ON "voice_sessions"("callId");

-- CreateIndex
CREATE INDEX "voice_sessions_organizationId_startedAt_idx" ON "voice_sessions"("organizationId", "startedAt");

-- CreateIndex
CREATE INDEX "voice_sessions_agentId_startedAt_idx" ON "voice_sessions"("agentId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "voice_transcripts_sessionId_sequence_key" ON "voice_transcripts"("sessionId", "sequence");

-- CreateIndex
CREATE INDEX "voice_recordings_organizationId_createdAt_idx" ON "voice_recordings"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "voice_analytics_organizationId_periodStart_idx" ON "voice_analytics"("organizationId", "periodStart");

-- CreateIndex
CREATE INDEX "voice_analytics_providerId_periodStart_idx" ON "voice_analytics"("providerId", "periodStart");

-- CreateIndex
CREATE INDEX "voice_analytics_agentId_periodStart_idx" ON "voice_analytics"("agentId", "periodStart");

-- AddForeignKey
ALTER TABLE "voice_providers" ADD CONSTRAINT "voice_providers_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voices" ADD CONSTRAINT "voices_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voices" ADD CONSTRAINT "voices_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "voice_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_favorites" ADD CONSTRAINT "voice_favorites_voiceId_fkey" FOREIGN KEY ("voiceId") REFERENCES "voices"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_profiles" ADD CONSTRAINT "voice_profiles_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_profiles" ADD CONSTRAINT "voice_profiles_voiceId_fkey" FOREIGN KEY ("voiceId") REFERENCES "voices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_clones" ADD CONSTRAINT "voice_clones_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_clones" ADD CONSTRAINT "voice_clones_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "voice_providers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_clones" ADD CONSTRAINT "voice_clones_voiceId_fkey" FOREIGN KEY ("voiceId") REFERENCES "voices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_voiceProfileId_fkey" FOREIGN KEY ("voiceProfileId") REFERENCES "voice_profiles"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agents" ADD CONSTRAINT "voice_agents_workflowId_fkey" FOREIGN KEY ("workflowId") REFERENCES "voice_workflows"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_knowledge_sources" ADD CONSTRAINT "voice_knowledge_sources_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agent_knowledge" ADD CONSTRAINT "voice_agent_knowledge_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "voice_agents"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_agent_knowledge" ADD CONSTRAINT "voice_agent_knowledge_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "voice_knowledge_sources"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_workflows" ADD CONSTRAINT "voice_workflows_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_changer_presets" ADD CONSTRAINT "voice_changer_presets_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_calls" ADD CONSTRAINT "voice_calls_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "voice_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_callId_fkey" FOREIGN KEY ("callId") REFERENCES "voice_calls"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_sessions" ADD CONSTRAINT "voice_sessions_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "voice_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_transcripts" ADD CONSTRAINT "voice_transcripts_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "voice_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_recordings" ADD CONSTRAINT "voice_recordings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_recordings" ADD CONSTRAINT "voice_recordings_callId_fkey" FOREIGN KEY ("callId") REFERENCES "voice_calls"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_recordings" ADD CONSTRAINT "voice_recordings_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "voice_sessions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_settings" ADD CONSTRAINT "voice_settings_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_analytics" ADD CONSTRAINT "voice_analytics_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_analytics" ADD CONSTRAINT "voice_analytics_providerId_fkey" FOREIGN KEY ("providerId") REFERENCES "voice_providers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_analytics" ADD CONSTRAINT "voice_analytics_agentId_fkey" FOREIGN KEY ("agentId") REFERENCES "voice_agents"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Keep new tables away from Supabase's Data API, like every other table (see 20261214000000_lock_down_data_api).
ALTER TABLE "voice_providers" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_favorites" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_profiles" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_clones" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_agents" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_knowledge_sources" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_agent_knowledge" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_workflows" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_changer_presets" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_calls" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_sessions" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_transcripts" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_recordings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_settings" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_analytics" ENABLE ROW LEVEL SECURITY;
