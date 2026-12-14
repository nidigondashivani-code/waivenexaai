import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { checkPasswordPolicy, PASSWORD_MIN_LENGTH } from '../common/password/password-policy.js';

/**
 * The strictest organization security policy that applies to a person, across every organization
 * they are an active member of. Account-level actions (password changes, session lifetime) are not
 * tied to one organization, so the strictest rule wins.
 */
export interface EffectiveAccountPolicy {
  passwordMinLength: number;
  passwordRequireUpper: boolean;
  passwordRequireLower: boolean;
  passwordRequireNumber: boolean;
  passwordRequireSymbol: boolean;
  /** null = passwords never expire */
  passwordExpiryDays: number | null;
  /** null = platform default refresh lifetime */
  sessionTimeoutMinutes: number | null;
  maxSessionsPerUser: number | null;
  /** Organizations that require 2FA (names, for messages) */
  mfaRequiredBy: string[];
}

const minOf = (values: (number | null | undefined)[]): number | null => {
  const nums = values.filter((v): v is number => typeof v === 'number' && v > 0);
  return nums.length ? Math.min(...nums) : null;
};

@Injectable()
export class AccountPolicyService {
  constructor(private readonly prisma: PrismaService) {}

  async forUser(userId: string): Promise<EffectiveAccountPolicy> {
    const memberships = await this.prisma.membership.findMany({
      where: { userId, status: 'ACTIVE' },
      select: { organizationId: true },
    });
    const orgIds = memberships.map((m) => m.organizationId);
    const rows = orgIds.length
      ? await this.prisma.securitySettings.findMany({ where: { organizationId: { in: orgIds } } })
      : [];
    const requiring = rows.filter((r) => r.require2fa).map((r) => r.organizationId);
    const orgs = requiring.length
      ? await this.prisma.organization.findMany({ where: { id: { in: requiring } }, select: { id: true, name: true } })
      : [];
    return {
      passwordMinLength: Math.max(PASSWORD_MIN_LENGTH, ...rows.map((r) => r.passwordMinLength)),
      passwordRequireUpper: rows.some((r) => r.passwordRequireUpper),
      passwordRequireLower: rows.some((r) => r.passwordRequireLower),
      passwordRequireNumber: rows.some((r) => r.passwordRequireNumber),
      passwordRequireSymbol: rows.some((r) => r.passwordRequireSymbol),
      passwordExpiryDays: minOf(rows.map((r) => r.passwordExpiryDays)),
      sessionTimeoutMinutes: minOf(rows.map((r) => r.sessionTimeoutMinutes)),
      maxSessionsPerUser: minOf(rows.map((r) => r.maxSessionsPerUser)),
      mfaRequiredBy: orgs.map((o) => o.name),
    };
  }

  /**
   * Platform password policy plus every organization rule that applies to this person.
   * Returns human-readable errors (empty = acceptable).
   */
  async passwordErrors(password: string, user: { id?: string | null; email: string }): Promise<string[]> {
    const base = checkPasswordPolicy(password, { email: user.email });
    const errors = [...base.errors];
    if (!user.id) return errors;
    const p = await this.forUser(user.id);
    const length = [...password].length;
    if (p.passwordMinLength > PASSWORD_MIN_LENGTH && length < p.passwordMinLength) {
      errors.push(`Your organization requires passwords of at least ${p.passwordMinLength} characters`);
    }
    // The platform policy already requires upper, lower, digit and symbol; organization rules can only add to it.
    return [...new Set(errors)];
  }

  /** When the current password expires (null = never). */
  passwordExpiresAt(user: { passwordChangedAt: Date | null; createdAt: Date }, policy: EffectiveAccountPolicy): Date | null {
    if (!policy.passwordExpiryDays) return null;
    const since = user.passwordChangedAt ?? user.createdAt;
    return new Date(since.getTime() + policy.passwordExpiryDays * 86_400_000);
  }
}
