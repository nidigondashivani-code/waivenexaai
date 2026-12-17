import { Injectable } from '@nestjs/common';
import { AccountPolicyService } from './account-policy.service.js';
import { MfaService } from './mfa.service.js';
import { UserAccountRepository } from '../models/repositories/user-account.repository.js';

/** The signed-in person's account security overview: 2FA state, password age / expiry and applicable policies. */
@Injectable()
export class AccountSecurityService {
  constructor(
    private readonly users: UserAccountRepository,
    private readonly mfa: MfaService,
    private readonly policy: AccountPolicyService,
  ) {}

  async overview(userId: string) {
    const [row, policy, mfa] = await Promise.all([
      this.users.findByIdOrThrow(userId),
      this.policy.forUser(userId),
      this.mfa.status(userId),
    ]);
    const expiresAt = row.passwordHash ? this.policy.passwordExpiresAt(row, policy) : null;
    return {
      mfa,
      hasPassword: row.passwordHash != null,
      passwordChangedAt: row.passwordChangedAt ?? null,
      passwordExpiresAt: expiresAt,
      passwordExpired: !!expiresAt && expiresAt.getTime() <= Date.now(),
      policy: {
        passwordMinLength: policy.passwordMinLength,
        passwordRequireUpper: true,
        passwordRequireLower: true,
        passwordRequireNumber: true,
        passwordRequireSymbol: true,
        passwordExpiryDays: policy.passwordExpiryDays,
        sessionTimeoutMinutes: policy.sessionTimeoutMinutes,
        maxSessionsPerUser: policy.maxSessionsPerUser,
        mfaRequiredBy: policy.mfaRequiredBy,
      },
    };
  }
}
