-- Merge the organization-level VIEWER role into MEMBER.
UPDATE "memberships" SET "role" = 'MEMBER' WHERE "role" = 'VIEWER';
UPDATE "invitations" SET "role" = 'MEMBER' WHERE "role" = 'VIEWER';

CREATE TYPE "MembershipRole_new" AS ENUM ('OWNER', 'ADMIN', 'MANAGER', 'MEMBER');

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
