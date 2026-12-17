/** Shapes of the personal account-security API (`/auth/security`, `/auth/mfa/*`, `/auth/password`). */

export interface MfaStatus {
  enabled: boolean;
  enabledAt: string | null;
  /** A secret was generated but never confirmed */
  pendingSetup: boolean;
  recoveryCodesRemaining: number;
}

export interface MfaSetup {
  secret: string;
  otpauthUrl: string;
  issuer: string;
  account: string;
}

export interface AccountSecurity {
  mfa: MfaStatus;
  hasPassword: boolean;
  passwordChangedAt: string | null;
  passwordExpiresAt: string | null;
  passwordExpired: boolean;
  /** Strictest policy across the organizations you belong to */
  policy: {
    passwordMinLength: number;
    passwordExpiryDays: number | null;
    sessionTimeoutMinutes: number | null;
    maxSessionsPerUser: number | null;
    /** Organizations that require two-factor authentication */
    mfaRequiredBy: string[];
  };
}
