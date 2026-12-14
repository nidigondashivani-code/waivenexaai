import { BadRequestException, ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import { CacheService } from '../../common/cache/cache.service.js';
import { EncryptionService } from '../../common/security/encryption.service.js';
import { AccessPolicyService } from '../../common/security/access-policy.service.js';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { generateOpaqueToken, sha256, verifyPassword } from '../../common/security/crypto.js';
import type { User } from '../../generated/prisma/client.js';
import {
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  otpauthUrl,
  RECOVERY_CODE_COUNT,
  verifyTotp,
} from './totp.js';

export const MFA_ISSUER = 'WaveNexa';
/** Lifetime of the "password OK, now enter your code" step. */
export const MFA_CHALLENGE_TTL_SECONDS = 300;
/** Wrong codes allowed per challenge before it is destroyed. */
export const MFA_CHALLENGE_MAX_ATTEMPTS = 5;

export interface MfaChallenge {
  mfaRequired: true;
  /** Opaque, single-use, short-lived. Only its hash is stored. */
  mfaToken: string;
  expiresIn: number;
  methods: ('totp' | 'recovery_code')[];
}

interface StoredChallenge {
  userId: string;
  rememberMe: boolean;
  method: string;
  attempts: number;
  expiresAt: number;
}

export interface MfaCodeInput {
  code?: string;
  recoveryCode?: string;
}

const challengeKey = (token: string) => `mfa:challenge:${sha256(token)}`;

/**
 * Two-factor authentication for a person's account: TOTP enrolment (secret encrypted at rest),
 * ten hashed single-use recovery codes, and the sign-in challenge issued after a correct password.
 */
@Injectable()
export class MfaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly encryption: EncryptionService,
    private readonly accessPolicy: AccessPolicyService,
    private readonly events: DomainEventsService,
  ) {}

  async status(userId: string) {
    const user = await this.requireUser(userId);
    return {
      enabled: !!user.mfaEnabledAt,
      enabledAt: user.mfaEnabledAt ?? null,
      pendingSetup: !user.mfaEnabledAt && !!user.mfaSecretEnc,
      recoveryCodesRemaining: user.mfaEnabledAt ? user.mfaRecoveryCodes.length : 0,
    };
  }

  /** Starts (or restarts) enrolment: a fresh secret, stored encrypted until confirmed. */
  async setup(userId: string) {
    const user = await this.requireUser(userId);
    if (user.mfaEnabledAt) throw alreadyEnabled();
    const secret = generateTotpSecret();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaSecretEnc: this.encryption.encrypt(secret) } });
    return {
      secret,
      otpauthUrl: otpauthUrl(MFA_ISSUER, user.email, secret),
      issuer: MFA_ISSUER,
      account: user.email,
    };
  }

  /** Confirms enrolment with a code from the app; returns the recovery codes (shown once). */
  async enable(userId: string, code: string) {
    const user = await this.requireUser(userId);
    if (user.mfaEnabledAt) throw alreadyEnabled();
    if (!user.mfaSecretEnc) {
      throw new BadRequestException({ message: 'Start two-factor setup first', code: 'MFA_SETUP_REQUIRED' });
    }
    if (!(await this.checkTotp(user, code))) throw invalidCode();
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabledAt: new Date(), mfaRecoveryCodes: recoveryCodes.map(hashRecoveryCode) },
    });
    await this.accessPolicy.invalidateUser(userId);
    this.events.publish('auth.mfa_enabled', null, {}, { actor: { type: 'user', id: userId, label: user.email } });
    return { enabled: true, recoveryCodes };
  }

  /** Turns 2FA off. Requires the account password, or a current code / recovery code. */
  async disable(userId: string, proof: { password?: string } & MfaCodeInput) {
    const user = await this.requireUser(userId);
    if (!user.mfaEnabledAt) {
      throw new BadRequestException({ message: 'Two-factor authentication is not enabled', code: 'MFA_NOT_ENABLED' });
    }
    let ok = false;
    if (proof.password && user.passwordHash) ok = await verifyPassword(proof.password, user.passwordHash);
    if (!ok && (proof.code || proof.recoveryCode)) ok = await this.verifySecondFactor(user, proof);
    if (!ok) {
      throw new UnauthorizedException({
        message: 'Confirm with your password or a valid authentication code',
        code: 'MFA_VERIFICATION_FAILED',
      });
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabledAt: null, mfaSecretEnc: null, mfaRecoveryCodes: [] },
    });
    await this.accessPolicy.invalidateUser(userId);
    this.events.publish('auth.mfa_disabled', null, {}, { actor: { type: 'user', id: userId, label: user.email } });
    return { enabled: false };
  }

  /** Replaces every recovery code (old ones stop working). Requires a current TOTP code. */
  async regenerateRecoveryCodes(userId: string, code: string) {
    const user = await this.requireUser(userId);
    if (!user.mfaEnabledAt) {
      throw new BadRequestException({ message: 'Two-factor authentication is not enabled', code: 'MFA_NOT_ENABLED' });
    }
    if (!(await this.checkTotp(user, code))) throw invalidCode();
    const recoveryCodes = generateRecoveryCodes();
    await this.prisma.user.update({ where: { id: userId }, data: { mfaRecoveryCodes: recoveryCodes.map(hashRecoveryCode) } });
    return { recoveryCodes, count: RECOVERY_CODE_COUNT };
  }

  // ── Sign-in challenge ───────────────────────────────────────────────────

  async createChallenge(userId: string, rememberMe: boolean, method: string): Promise<MfaChallenge> {
    const mfaToken = generateOpaqueToken(32);
    const stored: StoredChallenge = {
      userId,
      rememberMe,
      method,
      attempts: 0,
      expiresAt: Date.now() + MFA_CHALLENGE_TTL_SECONDS * 1000,
    };
    await this.cache.set(challengeKey(mfaToken), stored, MFA_CHALLENGE_TTL_SECONDS);
    return { mfaRequired: true, mfaToken, expiresIn: MFA_CHALLENGE_TTL_SECONDS, methods: ['totp', 'recovery_code'] };
  }

  /**
   * Verifies the second factor for a pending challenge. On success the challenge is consumed and the
   * user returned; wrong codes count towards MFA_CHALLENGE_MAX_ATTEMPTS, after which the token dies.
   */
  async completeChallenge(mfaToken: string, input: MfaCodeInput): Promise<{ user: User; rememberMe: boolean; method: string }> {
    const key = challengeKey(mfaToken);
    const stored = await this.cache.get<StoredChallenge>(key);
    if (!stored || stored.expiresAt <= Date.now()) {
      throw new UnauthorizedException({
        message: 'Your sign-in attempt expired. Please sign in again.',
        code: 'MFA_TOKEN_INVALID',
      });
    }
    const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user || !user.mfaEnabledAt) {
      await this.cache.del(key);
      throw new UnauthorizedException({ message: 'Your sign-in attempt expired. Please sign in again.', code: 'MFA_TOKEN_INVALID' });
    }
    if (await this.verifySecondFactor(user, input)) {
      await this.cache.del(key);
      return { user, rememberMe: stored.rememberMe, method: stored.method };
    }
    const attempts = stored.attempts + 1;
    if (attempts >= MFA_CHALLENGE_MAX_ATTEMPTS) {
      await this.cache.del(key);
    } else {
      const ttl = Math.max(1, Math.ceil((stored.expiresAt - Date.now()) / 1000));
      await this.cache.set(key, { ...stored, attempts }, ttl);
    }
    this.events.publish('auth.login_failed', null, { email: user.email, reason: 'invalid 2FA code' }, {
      actor: { type: 'user', id: user.id, label: user.email },
    });
    throw new UnauthorizedException({
      message:
        attempts >= MFA_CHALLENGE_MAX_ATTEMPTS
          ? 'Too many incorrect codes. Please sign in again.'
          : 'That code is not valid. Try again.',
      code: attempts >= MFA_CHALLENGE_MAX_ATTEMPTS ? 'MFA_TOKEN_INVALID' : 'MFA_CODE_INVALID',
      details: { attemptsRemaining: Math.max(0, MFA_CHALLENGE_MAX_ATTEMPTS - attempts) },
    });
  }

  /** TOTP code or a (consumed on use) recovery code. */
  async verifySecondFactor(user: User, input: MfaCodeInput): Promise<boolean> {
    if (input.code && (await this.checkTotp(user, input.code))) return true;
    if (input.recoveryCode) return this.consumeRecoveryCode(user, input.recoveryCode);
    return false;
  }

  private async checkTotp(user: User, code: string): Promise<boolean> {
    if (!user.mfaSecretEnc) return false;
    let secret: string;
    try {
      secret = this.encryption.decrypt(user.mfaSecretEnc);
    } catch {
      return false;
    }
    const counter = verifyTotp(secret, code);
    if (counter === null) return false;
    // Each code works once: an intercepted code cannot be replayed within its validity window.
    const usedKey = `mfa:used:${user.id}:${counter}`;
    if (await this.cache.get(usedKey)) return false;
    await this.cache.set(usedKey, 1, 120);
    return true;
  }

  private async consumeRecoveryCode(user: User, code: string): Promise<boolean> {
    const hash = hashRecoveryCode(code);
    if (!user.mfaRecoveryCodes.includes(hash)) return false;
    await this.prisma.user.update({
      where: { id: user.id },
      data: { mfaRecoveryCodes: user.mfaRecoveryCodes.filter((h) => h !== hash) },
    });
    return true;
  }

  private async requireUser(userId: string): Promise<User> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException({ message: 'User no longer exists', code: 'UNAUTHENTICATED' });
    return user;
  }
}

function alreadyEnabled() {
  return new ConflictException({ message: 'Two-factor authentication is already enabled', code: 'MFA_ALREADY_ENABLED' });
}
function invalidCode() {
  return new BadRequestException({ message: 'That code is not valid. Check your authenticator app and try again.', code: 'MFA_CODE_INVALID' });
}
