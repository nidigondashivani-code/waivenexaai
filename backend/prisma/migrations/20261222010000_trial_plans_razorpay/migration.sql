-- Free trial, database-driven plan pricing and limits, and the gateway payment trail.

-- AlterTable
ALTER TABLE "subscriptions"
  ADD COLUMN "trialStartedAt" TIMESTAMP(3),
  ADD COLUMN "startedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "subscription_plans"
  ADD COLUMN "maxAgents" INTEGER,
  ADD COLUMN "maxDocuments" INTEGER,
  ADD COLUMN "whatsappMessages" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "price" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "currency" TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN "billingCycle" "BillingCycle" NOT NULL DEFAULT 'MONTHLY',
  ADD COLUMN "yearlyPrice" INTEGER,
  ADD COLUMN "priceUsd" INTEGER,
  ADD COLUMN "yearlyPriceUsd" INTEGER,
  ADD COLUMN "customPricing" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "trialDays" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "razorpayPlanId" TEXT,
  ADD COLUMN "razorpayYearlyPlanId" TEXT,
  ADD COLUMN "recommended" BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE "payment_transactions" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "subscriptionId" UUID,
    "provider" TEXT NOT NULL DEFAULT 'razorpay',
    "razorpayPaymentId" TEXT,
    "razorpaySubscriptionId" TEXT,
    "eventId" TEXT,
    "eventType" TEXT NOT NULL,
    "planKey" TEXT,
    "billingCycle" TEXT,
    "amount" INTEGER NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" TEXT NOT NULL,
    "paymentMethod" TEXT,
    "failureReason" TEXT,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "payment_transactions_eventId_key" ON "payment_transactions"("eventId");
CREATE INDEX "payment_transactions_organizationId_createdAt_idx" ON "payment_transactions"("organizationId", "createdAt");
CREATE INDEX "payment_transactions_razorpaySubscriptionId_idx" ON "payment_transactions"("razorpaySubscriptionId");
CREATE INDEX "payment_transactions_razorpayPaymentId_idx" ON "payment_transactions"("razorpayPaymentId");
CREATE INDEX "subscriptions_status_trialEndsAt_idx" ON "subscriptions"("status", "trialEndsAt");

-- AddForeignKey
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "payment_transactions" ADD CONSTRAINT "payment_transactions_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "subscriptions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Keep the new table away from Supabase's Data API (see 20261214000000_lock_down_data_api).
ALTER TABLE "payment_transactions" ENABLE ROW LEVEL SECURITY;

-- ── Plan catalog ────────────────────────────────────────────────────────────
-- "Growth" becomes "Professional"; rows that point at it follow.
UPDATE "subscription_plans" SET "key" = 'professional' WHERE "key" = 'growth'
  AND NOT EXISTS (SELECT 1 FROM "subscription_plans" WHERE "key" = 'professional');
UPDATE "subscriptions" SET "planKey" = 'professional' WHERE "planKey" = 'growth';
UPDATE "users" SET "pendingPlanKey" = 'professional' WHERE "pendingPlanKey" = 'growth';
UPDATE "coupons" SET "planKeys" = array_replace("planKeys", 'growth', 'professional') WHERE 'growth' = ANY("planKeys");

-- The five plans. Prices are in paise (INR) and cents (USD). NULL limit = unlimited.
INSERT INTO "subscription_plans"
  ("id", "key", "name", "description", "sortOrder", "price", "currency", "billingCycle", "yearlyPrice", "priceUsd", "yearlyPriceUsd",
   "customPricing", "trialDays", "monthlyCredits", "voiceMinutes", "teamLimit", "maxAgents", "maxDocuments", "storageGb",
   "whatsappMessages", "aiRequests", "recommended", "features", "active", "updatedAt")
VALUES
  (gen_random_uuid(), 'free', 'Free Trial', 'Try GAVOX AI free for 2 days. No card needed.', 0, 0, 'INR', 'MONTHLY', 0, 0, 0,
   false, 2, 1000, 50, 1, 1, 10, 1, 100, 10000, false,
   ARRAY['1,000 AI credits', '50 voice minutes', '1 voice agent', '1 user', '10 knowledge documents'], true, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'starter', 'Starter', 'For small teams getting started with AI voice agents.', 1, 99900, 'INR', 'MONTHLY', 999000, 1200, 12000,
   false, 0, 10000, 500, 5, 2, 100, 10, 2000, 100000, false,
   ARRAY['10,000 AI credits a month', '500 voice minutes', '2 voice agents', '5 users', '100 knowledge documents', 'Email support'], true, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'professional', 'Professional', 'For growing teams running daily operations on GAVOX AI.', 2, 499900, 'INR', 'MONTHLY', 4999000, 5900, 59000,
   false, 0, 75000, 5000, 25, 10, NULL, 100, 10000, 1000000, true,
   ARRAY['75,000 AI credits a month', '5,000 voice minutes', '10 voice agents', '25 users', 'Unlimited knowledge documents', 'Priority support'], true, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'business', 'Business', 'For larger teams with high call volumes.', 3, 1499900, 'INR', 'MONTHLY', 14999000, 17900, 179000,
   false, 0, 250000, 20000, 100, 50, NULL, 500, 50000, 5000000, false,
   ARRAY['250,000 AI credits a month', '20,000 voice minutes', '50 voice agents', '100 users', 'Unlimited knowledge documents', 'SSO and IP allowlist'], true, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'enterprise', 'Enterprise', 'Custom pricing, credits and limits for large organizations.', 4, 0, 'INR', 'MONTHLY', 0, 0, 0,
   true, 0, 1000000, 100000, NULL, NULL, NULL, 1000, 100000, 10000000, false,
   ARRAY['Custom AI credits', 'Unlimited users', 'Unlimited voice agents', 'Dedicated success manager', 'Custom contract'], true, CURRENT_TIMESTAMP)
ON CONFLICT ("key") DO UPDATE SET
  "name" = EXCLUDED."name", "description" = EXCLUDED."description", "sortOrder" = EXCLUDED."sortOrder",
  "price" = EXCLUDED."price", "currency" = EXCLUDED."currency", "billingCycle" = EXCLUDED."billingCycle",
  "yearlyPrice" = EXCLUDED."yearlyPrice", "priceUsd" = EXCLUDED."priceUsd", "yearlyPriceUsd" = EXCLUDED."yearlyPriceUsd",
  "customPricing" = EXCLUDED."customPricing", "trialDays" = EXCLUDED."trialDays",
  "monthlyCredits" = EXCLUDED."monthlyCredits", "voiceMinutes" = EXCLUDED."voiceMinutes", "teamLimit" = EXCLUDED."teamLimit",
  "maxAgents" = EXCLUDED."maxAgents", "maxDocuments" = EXCLUDED."maxDocuments", "storageGb" = EXCLUDED."storageGb",
  "whatsappMessages" = EXCLUDED."whatsappMessages", "aiRequests" = EXCLUDED."aiRequests",
  "recommended" = EXCLUDED."recommended", "features" = EXCLUDED."features", "updatedAt" = CURRENT_TIMESTAMP;

-- ── Existing organizations ──────────────────────────────────────────────────
-- There is no free-forever plan any more: organizations on it get the 2-day trial, starting now.
UPDATE "subscriptions" SET
  "status" = 'TRIALING',
  "trialStartedAt" = CURRENT_TIMESTAMP,
  "trialEndsAt" = CURRENT_TIMESTAMP + INTERVAL '2 days',
  "currentPeriodStart" = CURRENT_TIMESTAMP,
  "currentPeriodEnd" = CURRENT_TIMESTAMP + INTERVAL '2 days',
  "cancelAtPeriodEnd" = false
WHERE "planKey" = 'free';

UPDATE "credit_wallets" w SET "expiresAt" = s."trialEndsAt"
FROM "subscriptions" s
WHERE s."organizationId" = w."organizationId" AND s."planKey" = 'free';

UPDATE "subscriptions" s SET "planId" = p."id" FROM "subscription_plans" p WHERE p."key" = s."planKey";
UPDATE "subscriptions" SET "startedAt" = "createdAt" WHERE "planKey" <> 'free' AND "startedAt" IS NULL;
