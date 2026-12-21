-- Create feature_management table for Super Admin feature controls
CREATE TABLE IF NOT EXISTS "feature_management" (
  "id" UUID NOT NULL DEFAULT gen_random_uuid(),
  "key" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "description" TEXT,
  "enabled" BOOLEAN NOT NULL DEFAULT true,
  "availablePlans" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "usageLimit" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "feature_management_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "feature_management_key_key" UNIQUE ("key")
);
