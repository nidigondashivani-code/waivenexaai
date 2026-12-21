ALTER TABLE subscriptions
  ADD COLUMN "trialCalls" integer NOT NULL DEFAULT 0 CHECK ("trialCalls" >= 0),
  ADD COLUMN "trialAgents" integer NOT NULL DEFAULT 0 CHECK ("trialAgents" >= 0);

-- Count existing resources without deleting or disabling any of them.
UPDATE subscriptions s SET
  "trialCalls" = (SELECT count(*) FROM voice_calls c WHERE c."organizationId" = s."organizationId"),
  "trialAgents" = (SELECT count(*) FROM voice_agents a WHERE a."organizationId" = s."organizationId")
WHERE s."trialUsed" AND s.status IN ('TRIAL_ACTIVE', 'TRIAL_EXPIRED');
