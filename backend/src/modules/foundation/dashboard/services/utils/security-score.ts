import type { SecurityCheck } from '#modules/foundation/dashboard/models/interfaces/dashboard.types.js';

export interface SecurityInputs {
  require2fa: boolean;
  passwordMinLength: number;
  passwordRequireUpper: boolean;
  passwordRequireLower: boolean;
  passwordRequireNumber: boolean;
  passwordRequireSymbol: boolean;
  sessionTimeoutMinutes: number | null;
  ipAllowlist: string[];
  blockedIpCount: number;
  allowedDomains: string[];
  ssoEnabled: boolean;
  mfaEnabled: number;
  activeMembers: number;
}

/** Schema defaults, for organizations that never saved security settings. */
export const DEFAULT_SECURITY: Omit<SecurityInputs, 'blockedIpCount' | 'mfaEnabled' | 'activeMembers'> = {
  require2fa: false,
  passwordMinLength: 12,
  passwordRequireUpper: true,
  passwordRequireLower: true,
  passwordRequireNumber: true,
  passwordRequireSymbol: false,
  sessionTimeoutMinutes: null,
  ipAllowlist: [],
  allowedDomains: [],
  ssoEnabled: false,
};

/**
 * Posture score (0–100) from the organization's own policies. Pure function: the dashboard shows
 * it as an at-a-glance indicator and links to Security for the full review.
 */
export function securityScore(i: SecurityInputs): { score: number; grade: 'A' | 'B' | 'C' | 'D' | 'F'; checks: SecurityCheck[] } {
  const complexity = [i.passwordRequireUpper, i.passwordRequireLower, i.passwordRequireNumber, i.passwordRequireSymbol].filter(Boolean).length;
  const adoption = i.activeMembers > 0 ? i.mfaEnabled / i.activeMembers : 0;
  const check = (key: string, label: string, weight: number, ratio: number): SecurityCheck => {
    const r = Math.max(0, Math.min(1, ratio));
    return { key, label, weight, earned: Math.round(weight * r), passed: r >= 1 };
  };
  const checks = [
    check('require_2fa', 'Two-factor authentication required for all members', 20, i.require2fa ? 1 : 0),
    check('mfa_adoption', 'Members using two-factor authentication', 20, i.require2fa ? 1 : adoption),
    check('password_length', 'Passwords of at least 12 characters', 10, i.passwordMinLength >= 12 ? 1 : i.passwordMinLength / 12),
    check('password_complexity', 'Password complexity (3+ character classes)', 10, complexity >= 3 ? 1 : complexity / 3),
    check('session_timeout', 'Idle session timeout configured', 10, i.sessionTimeoutMinutes ? 1 : 0),
    check('network', 'IP allowlist or block list in place', 10, i.ipAllowlist.length > 0 || i.blockedIpCount > 0 ? 1 : 0),
    check('domains', 'Sign-ups restricted to company email domains', 10, i.allowedDomains.length > 0 ? 1 : 0),
    check('sso', 'Single sign-on enabled', 10, i.ssoEnabled ? 1 : 0),
  ];
  const score = checks.reduce((t, c) => t + c.earned, 0);
  const grade = score >= 90 ? 'A' : score >= 75 ? 'B' : score >= 60 ? 'C' : score >= 40 ? 'D' : 'F';
  return { score, grade, checks };
}
