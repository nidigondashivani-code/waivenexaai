-- Add Stripe recurring price IDs to subscription_plans
ALTER TABLE "subscription_plans"
  ADD COLUMN IF NOT EXISTS "stripePriceId" TEXT,
  ADD COLUMN IF NOT EXISTS "stripeYearlyPriceId" TEXT;
