import { createHash } from 'node:crypto';
import type { RateLimitStorage } from '#app/services/cache/rate-limit.storage.js';
import { BadRequestException, TooManyRequestsException } from '#app/utils/http-exceptions.js';
import { checkPasswordPolicy } from '#app/utils/password/password-policy.js';

const WINDOW_MS = 15 * 60_000;
/** Per email address and window, on top of the per-IP limits of the routes. */
const LIMITS = { send: 5, verify: 15 } as const;

/** Rules of the sign-up flow that go beyond the shape of the request. */
export class SignupGuardService {
  constructor(private readonly storage: RateLimitStorage) {}

  /** 429 OTP_RATE_LIMIT once an address has used up its codes ("send") or its guesses ("verify"). */
  async limit(email: string, action: keyof typeof LIMITS): Promise<void> {
    const key = `${action}:${createHash('sha256').update(email).digest('hex')}`;
    const result = await this.storage.increment(key, WINDOW_MS, LIMITS[action], WINDOW_MS, 'registration');
    if (result.isBlocked) {
      throw new TooManyRequestsException({ code: 'OTP_RATE_LIMIT', message: 'Too many attempts. Try again later.' });
    }
  }

  checkPassword(input: { email: string; password: string; confirmPassword: string }): void {
    if (input.password !== input.confirmPassword) {
      throw new BadRequestException({ code: 'VALIDATION_FAILED', message: ['Passwords do not match.'] });
    }
    // Beyond the form's rules, the API also refuses passwords from the common-password list.
    if (!checkPasswordPolicy(input.password, { email: input.email }).checks.notCommon) {
      throw new BadRequestException({ code: 'WEAK_PASSWORD', message: 'This password is too common. Choose a less predictable one.' });
    }
  }
}
