-- New subscription states: the trial or paid period ended (EXPIRED), paused at the gateway (PAUSED).
-- Kept in their own migration: PostgreSQL cannot use an enum value in the transaction that adds it.
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'EXPIRED';
ALTER TYPE "SubscriptionStatus" ADD VALUE IF NOT EXISTS 'PAUSED';
