/**
 * Invitation links for the mock API. The token in `/invite?token=…` is `wn-invite-<membershipId>`
 * (a resend appends `-2`, `-3` … and the older link stops working); the bare membership id of an
 * INVITED membership is accepted too. Tokens are at least 20 characters, as the invite page expects.
 */
import { daysFromNow, MockHttpError } from "@/services/mock/http";
import { table, type MembershipRow, type MockDb } from "@/services/mock/core/tables";

export const INVITATION_TTL_DAYS = 7;

export interface InvitationRow {
  id: string;
  token: string;
  organizationId: string;
  membershipId: string;
  userId: string;
  email: string;
  role: MembershipRow["role"];
  invitedById: string | null;
  message: string | null;
  createdAt: string;
  expiresAt: string;
  acceptedAt: string | null;
  revokedAt: string | null;
}

export const invitationTable = (db: MockDb) => table<InvitationRow>(db, "invitations");

export const baseToken = (membershipId: string) => `wn-invite-${membershipId}`;

/** Creates a fresh link for the membership (older open links are revoked). */
export function issueInvitation(
  db: MockDb,
  m: MembershipRow,
  email: string,
  opts: { invitedById: string | null; message?: string | null; createdAt?: string; expiresAt?: string },
): InvitationRow {
  const now = opts.createdAt ?? new Date().toISOString();
  const rows = invitationTable(db);
  const previous = rows.filter((r) => r.membershipId === m.id);
  for (const r of previous) if (!r.acceptedAt && !r.revokedAt) r.revokedAt = now;
  const token = previous.length === 0 ? baseToken(m.id) : `${baseToken(m.id)}-${previous.length + 1}`;
  const row: InvitationRow = {
    id: `inv_${m.id}_${previous.length + 1}`,
    token,
    organizationId: m.organizationId,
    membershipId: m.id,
    userId: m.userId,
    email,
    role: m.role,
    invitedById: opts.invitedById,
    message: opts.message ?? null,
    createdAt: now,
    expiresAt: opts.expiresAt ?? daysFromNow(INVITATION_TTL_DAYS),
    acceptedAt: null,
    revokedAt: null,
  };
  rows.push(row);
  m.invitationExpiresAt = row.expiresAt;
  return row;
}

/** The open invitation of an INVITED membership (created on the fly for memberships without one). */
export function currentInvitation(db: MockDb, m: MembershipRow): InvitationRow | null {
  if (m.status !== "INVITED") return null;
  const open = invitationTable(db)
    .filter((r) => r.membershipId === m.id && !r.acceptedAt && !r.revokedAt)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  if (open) return open;
  const email = db.accounts.find((a) => a.id === m.userId)?.email ?? "";
  return issueInvitation(db, m, email, { invitedById: m.invitedById, createdAt: m.createdAt, expiresAt: m.invitationExpiresAt ?? undefined });
}

const invalid = () => new MockHttpError(404, "INVITATION_INVALID", "This invitation link is invalid");
const gone = (code: string, message: string) => new MockHttpError(410, code, message);

/** Resolves a token to a usable invitation and its membership, or throws like the API. */
export function findUsable(db: MockDb, token: string): { inv: InvitationRow; membership: MembershipRow } {
  let inv = invitationTable(db).find((r) => r.token === token);
  if (!inv) {
    const m = db.memberships.find((x) => x.id === token && x.status === "INVITED");
    inv = m ? (currentInvitation(db, m) ?? undefined) : undefined;
  }
  if (!inv) throw invalid();
  if (inv.revokedAt) throw gone("INVITATION_REVOKED", "This invitation was revoked");
  if (inv.acceptedAt) throw gone("INVITATION_ACCEPTED", "This invitation has already been used");
  const membership = db.memberships.find((x) => x.id === inv.membershipId);
  if (!membership) throw invalid();
  if (membership.status !== "INVITED") throw gone("INVITATION_ACCEPTED", "This invitation has already been used");
  if (inv.expiresAt <= new Date().toISOString()) throw gone("INVITATION_EXPIRED", "This invitation has expired. Ask for a new one.");
  return { inv, membership };
}

/** Accounts that exist only to hold an invitation (no password, never verified, never signed in). */
export const isPlaceholder = (a: { password: string | null; emailVerified: boolean; lastLoginAt: string | null }) =>
  !a.password && !a.emailVerified && !a.lastLoginAt;
