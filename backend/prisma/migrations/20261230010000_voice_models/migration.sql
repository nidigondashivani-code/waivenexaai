-- CreateTable
CREATE TABLE "voice_models" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "plans" TEXT[] DEFAULT ARRAY[]::TEXT[],

    CONSTRAINT "voice_models_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_model_access" (
    "organizationId" UUID NOT NULL,
    "modelId" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "dailyLimit" INTEGER,

    CONSTRAINT "voice_model_access_pkey" PRIMARY KEY ("organizationId","modelId")
);

-- CreateTable
CREATE TABLE "voice_inference" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "agentId" UUID NOT NULL,
    "modelId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "fallback" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL,
    "firstMs" INTEGER,
    "latencyMs" INTEGER,
    "inputTokens" INTEGER,
    "outputTokens" INTEGER,

    CONSTRAINT "voice_inference_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "voice_policy_audit" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "change" JSONB NOT NULL,

    CONSTRAINT "voice_policy_audit_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "voice_inference_organizationId_modelId_createdAt_idx" ON "voice_inference"("organizationId", "modelId", "createdAt");

-- CreateIndex
CREATE INDEX "voice_inference_createdAt_idx" ON "voice_inference"("createdAt");

-- AddForeignKey
ALTER TABLE "voice_model_access" ADD CONSTRAINT "voice_model_access_modelId_fkey" FOREIGN KEY ("modelId") REFERENCES "voice_models"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_model_access" ADD CONSTRAINT "voice_model_access_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_inference" ADD CONSTRAINT "voice_inference_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
INSERT INTO "voice_models" ("id","name") VALUES
 ('llama3.1:8b','Llama 3.1 8B'),
 ('deepseek-r1:7b','DeepSeek R1 Distill 7B'),
 ('qwen2.5:14b','Qwen 2.5 14B');
ALTER TABLE "voice_model_access" ADD CONSTRAINT "daily_limit_positive" CHECK ("dailyLimit" > 0);
ALTER TABLE "voice_models" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_model_access" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_inference" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "voice_policy_audit" ENABLE ROW LEVEL SECURITY;
