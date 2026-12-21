CREATE TABLE trial_policy (
  id integer PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  hours integer NOT NULL DEFAULT 48 CHECK (hours BETWEEN 1 AND 720),
  operations integer NOT NULL DEFAULT 50 CHECK (operations BETWEEN 0 AND 10000),
  "updatedAt" timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
INSERT INTO trial_policy DEFAULT VALUES;
ALTER TABLE trial_policy ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions
  ADD COLUMN "trialStartedAt" timestamp(3),
  ADD COLUMN "trialUsed" boolean NOT NULL DEFAULT false,
  ADD COLUMN "trialLimit" integer NOT NULL DEFAULT 50 CHECK ("trialLimit" >= 0),
  ADD COLUMN "trialUsage" integer NOT NULL DEFAULT 0 CHECK ("trialUsage" >= 0),
  ADD COLUMN "activatedAt" timestamp(3),
  ADD COLUMN "trialNotices" text[] DEFAULT ARRAY[]::text[],
  ADD COLUMN "requestedPlan" text;
CREATE INDEX "subscriptions_status_trialEndsAt_idx" ON subscriptions(status, "trialEndsAt");

-- Only new organizations enter the program. Existing tenants retain their billing state.
CREATE FUNCTION start_organization_trial() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  started timestamp(3) := clock_timestamp() AT TIME ZONE 'UTC';
  policy trial_policy%ROWTYPE;
  ends timestamp(3);
  sid uuid := gen_random_uuid();
BEGIN
  IF NEW."createdById" IS NULL THEN RETURN NEW; END IF;
  IF NOT EXISTS (SELECT 1 FROM users WHERE id=NEW."createdById" AND "emailVerifiedAt" IS NOT NULL)
    THEN RAISE EXCEPTION 'Verified organization owner required'; END IF;
  SELECT * INTO STRICT policy FROM trial_policy WHERE id=1;
  ends := started + make_interval(hours => policy.hours);
  INSERT INTO subscriptions (id,"organizationId",status,"trialStartedAt","trialEndsAt","trialUsed","trialLimit","currentPeriodStart","currentPeriodEnd","updatedAt")
    VALUES (sid,NEW.id,'TRIAL_ACTIVE',started,ends,true,policy.operations,started,ends,started);
  INSERT INTO audit_logs (id,"organizationId","actorUserId",module,action,"entityType","entityId","newValue")
    VALUES (gen_random_uuid(),NEW.id,NEW."createdById",'trials','CREATE','subscription',sid::text,jsonb_build_object('trialEndsAt',ends));
  RETURN NEW;
END $$;
CREATE TRIGGER organization_trial AFTER INSERT ON organizations
  FOR EACH ROW EXECUTE FUNCTION start_organization_trial();
