ALTER TABLE "users" ADD COLUMN "pendingOrganization" TEXT, ADD COLUMN "pendingUntil" TIMESTAMP(3);
CREATE INDEX "users_pendingUntil_idx" ON "users"("pendingUntil");
