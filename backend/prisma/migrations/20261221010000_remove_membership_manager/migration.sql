-- Organization hierarchy is now OWNER/ADMIN/MEMBER. Existing manager memberships
-- become employees so no customer account loses access during the migration.
UPDATE "memberships" SET "role" = 'MEMBER' WHERE "role" = 'MANAGER';
UPDATE "invitations" SET "role" = 'MEMBER' WHERE "role" = 'MANAGER';

CREATE TYPE "MembershipRole_new" AS ENUM ('OWNER', 'ADMIN', 'MEMBER');

ALTER TABLE "memberships" ALTER COLUMN "role" DROP DEFAULT;
ALTER TABLE "memberships"
  ALTER COLUMN "role" TYPE "MembershipRole_new"
  USING ("role"::text::"MembershipRole_new");

ALTER TABLE "invitations"
  ALTER COLUMN "role" TYPE "MembershipRole_new"
  USING ("role"::text::"MembershipRole_new");

DROP TYPE "MembershipRole";
ALTER TYPE "MembershipRole_new" RENAME TO "MembershipRole";

ALTER TABLE "memberships"
  ALTER COLUMN "role" SET DEFAULT 'MEMBER';
