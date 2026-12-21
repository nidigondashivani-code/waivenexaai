-- AlterTable
ALTER TABLE "voice_profiles" ADD COLUMN     "departmentId" UUID,
ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "voice_clones" ADD COLUMN     "departmentId" UUID,
ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "voice_agents" ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "voice_knowledge_sources" ADD COLUMN     "baseId" UUID,
ADD COLUMN     "createdById" UUID,
ADD COLUMN     "departmentId" UUID,
ADD COLUMN     "enabled" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "voice_workflows" ADD COLUMN     "createdById" UUID,
ADD COLUMN     "departmentId" UUID;

-- CreateIndex
CREATE INDEX "voice_profiles_departmentId_idx" ON "voice_profiles"("departmentId");

-- CreateIndex
CREATE INDEX "voice_clones_departmentId_idx" ON "voice_clones"("departmentId");

-- CreateIndex
CREATE INDEX "voice_agents_departmentId_idx" ON "voice_agents"("departmentId");

-- CreateIndex
CREATE INDEX "voice_knowledge_sources_departmentId_idx" ON "voice_knowledge_sources"("departmentId");

-- CreateIndex
CREATE INDEX "voice_knowledge_sources_baseId_idx" ON "voice_knowledge_sources"("baseId");

-- CreateIndex
CREATE INDEX "voice_workflows_departmentId_idx" ON "voice_workflows"("departmentId");

-- AddForeignKey
ALTER TABLE "voice_profiles" ADD CONSTRAINT "voice_profiles_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_clones" ADD CONSTRAINT "voice_clones_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_knowledge_sources" ADD CONSTRAINT "voice_knowledge_sources_baseId_fkey" FOREIGN KEY ("baseId") REFERENCES "knowledge_bases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_knowledge_sources" ADD CONSTRAINT "voice_knowledge_sources_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voice_workflows" ADD CONSTRAINT "voice_workflows_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

