-- Stable pagination for the voice picker and most recently updated agent pages.
CREATE INDEX "voice_agents_organizationId_name_id_idx" ON "voice_agents" ("organizationId", "name", "id");
CREATE INDEX "voice_agents_organizationId_updatedAt_id_idx" ON "voice_agents" ("organizationId", "updatedAt" DESC, "id");

-- Both the dashboard and analytics use the effective timestamp of a call.
CREATE INDEX "voice_calls_org_effective_time_idx"
  ON "voice_calls" ("organizationId", (COALESCE("startedAt", "queuedAt", "createdAt")));
