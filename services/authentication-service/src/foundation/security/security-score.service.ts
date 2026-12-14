import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { SecuritySettingsService } from './security-settings.service.js';

export interface SecurityScoreFactor {
  key: string;
  label: string;
  passed: boolean;
  /** Points this factor is worth (weights add up to 100) */
  weight: number;
  hint: string;
}

export interface SecurityScore {
  /** 0–100 */
  score: number;
  factors: SecurityScoreFactor[];
}

/** API keys unused for this long (or never used and older than this) count as stale. */
export const STALE_API_KEY_DAYS = 90;
/** Share of members with 2FA needed to pass the adoption factor. */
const MFA_ADOPTION_TARGET = 0.9;

/**
 * Security posture score for the dashboard: a weighted checklist of the organization's policies and
 * hygiene. Partial credit is given for 2FA adoption; every other factor is pass / fail.
 */
@Injectable()
export class SecurityScoreService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: SecuritySettingsService,
  ) {}

  async score(organizationId: string): Promise<SecurityScore> {
    const now = new Date();
    const staleBefore = new Date(now.getTime() - STALE_API_KEY_DAYS * 86_400_000);
    const [s, members, staleKeys] = await Promise.all([
      this.settings.row(organizationId),
      this.prisma.membership.findMany({
        where: { organizationId, status: 'ACTIVE' },
        include: { user: { select: { mfaEnabledAt: true } } },
      }),
      this.prisma.apiKey.count({
        where: {
          organizationId,
          revokedAt: null,
          AND: [
            { OR: [{ expiresAt: null }, { expiresAt: { gt: now } }] },
            { OR: [{ lastUsedAt: { lt: staleBefore } }, { lastUsedAt: null, createdAt: { lt: staleBefore } }] },
          ],
        },
      }),
    ]);

    const withMfa = members.filter((m) => !!m.user?.mfaEnabledAt).length;
    const adoption = members.length ? withMfa / members.length : 0;
    const classes = [s.passwordRequireUpper, s.passwordRequireLower, s.passwordRequireNumber, s.passwordRequireSymbol].filter(Boolean).length;
    const strongPasswords = s.passwordMinLength >= 12 && classes >= 3;
    const pct = Math.round(adoption * 100);

    const factors: (SecurityScoreFactor & { credit: number })[] = [
      factor('require_2fa', 'Two-factor authentication required', 25, s.require2fa, s.require2fa
        ? 'Every member must use 2FA to access the organization.'
        : 'Require 2FA for all members in Security › Authentication.'),
      {
        ...factor('mfa_adoption', 'Members using 2FA', 20, adoption >= MFA_ADOPTION_TARGET,
          `${withMfa} of ${members.length} active members (${pct}%) have 2FA on.` +
            (adoption >= MFA_ADOPTION_TARGET ? '' : ` Aim for at least ${MFA_ADOPTION_TARGET * 100}%.`)),
        credit: adoption,
      },
      factor('password_policy', 'Strong password policy', 15, strongPasswords, strongPasswords
        ? `Minimum ${s.passwordMinLength} characters with ${classes} character classes.`
        : 'Require at least 12 characters and 3 character classes.'),
      factor('session_timeout', 'Idle session timeout', 10, !!s.sessionTimeoutMinutes, s.sessionTimeoutMinutes
        ? `Idle sessions end after ${s.sessionTimeoutMinutes} minutes.`
        : 'Set an idle session timeout so unattended sessions end.'),
      factor('ip_allowlist', 'IP allowlist', 10, s.ipAllowlist.length > 0, s.ipAllowlist.length
        ? `Access limited to ${s.ipAllowlist.length} address range${s.ipAllowlist.length === 1 ? '' : 's'}.`
        : 'Restrict access to your office or VPN addresses.'),
      factor('sso', 'Single sign-on', 10, s.ssoEnabled, s.ssoEnabled
        ? 'Members can sign in with your identity provider.'
        : 'Connect your identity provider (OIDC) for central sign-in.'),
      factor('stale_api_keys', 'No stale API keys', 10, staleKeys === 0, staleKeys === 0
        ? `No active API key has gone unused for ${STALE_API_KEY_DAYS} days.`
        : `${staleKeys} active API key${staleKeys === 1 ? ' has' : 's have'} not been used for ${STALE_API_KEY_DAYS}+ days. Revoke unused keys.`),
    ];

    const score = Math.round(factors.reduce((t, f) => t + f.weight * f.credit, 0));
    return { score: Math.max(0, Math.min(100, score)), factors: factors.map(({ credit: _credit, ...f }) => f) };
  }
}

function factor(key: string, label: string, weight: number, passed: boolean, hint: string) {
  return { key, label, weight, passed, hint, credit: passed ? 1 : 0 };
}
