CREATE TABLE "SupportTicket" (
  "id" UUID PRIMARY KEY,
  "organizationId" UUID,
  "userId" UUID,
  "category" TEXT NOT NULL,
  "priority" TEXT NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'OPEN',
  "details" TEXT NOT NULL,
  "screenshot" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "SupportTicket_createdAt_id_idx" ON "SupportTicket" ("createdAt","id");
-- Supabase's public Data API must never expose ticket rows.
ALTER TABLE "SupportTicket" ENABLE ROW LEVEL SECURITY;
