-- Voice AI agents: who added a library voice, and a reporting view of each agent's voice settings.

-- Who added a voice (cloned voices). Voices synced from a provider have none.
ALTER TABLE "voices" ADD COLUMN "createdById" UUID;

UPDATE "voices" v
SET "createdById" = c."createdById"
FROM "voice_clones" c
WHERE c."voiceId" = v."id" AND v."createdById" IS NULL;

-- One row per agent that has a voice. Read-only: an agent's voice settings live on its voice profile
-- (voice_profiles.settings), the single source of truth; change them through the API
-- (POST /voice/settings or PUT /voice/agents/:agentId/voice).
CREATE VIEW "agent_voice_settings" AS
SELECT
    a."id"                                          AS "id",
    a."organizationId"                              AS "organization_id",
    a."id"                                          AS "agent_id",
    p."id"                                          AS "profile_id",
    v."id"                                          AS "voice_id",
    v."name"                                        AS "voice_name",
    lower(pr."key"::text)                           AS "provider",
    v."providerVoiceId"                             AS "provider_voice_id",
    p."language"                                    AS "language",
    (p."settings" ->> 'stability')::double precision  AS "stability",
    (p."settings" ->> 'similarity')::double precision AS "similarity_boost",
    (p."settings" ->> 'style')::double precision      AS "style",
    (p."settings" ->> 'speed')::double precision      AS "speaking_speed",
    (p."settings" ->> 'speakerBoost')::boolean        AS "speaker_boost",
    greatest(a."updatedAt", p."updatedAt")          AS "updated_at"
FROM "voice_agents" a
JOIN "voice_profiles" p ON p."id" = a."voiceProfileId"
JOIN "voices" v ON v."id" = p."voiceId"
JOIN "voice_providers" pr ON pr."id" = v."providerId";
