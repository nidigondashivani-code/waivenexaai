import { BadRequestException, ConflictException, ForbiddenException, UnauthorizedException } from '#app/utils/http-exceptions.js';
import { getDummyPasswordHash, hashPassword, needsRehash, verifyPassword } from '#app/utils/password/password-hash.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { DomainEventsService } from '#app/events/domain-events.service.js';
import { PermissionResolver } from '#app/services/rbac/permission-resolver.service.js';
import type { RequestMeta } from '#app/utils/request-meta.js';
import type { User } from '#app/prisma/generated/prisma/client.js';
import { EmailVerificationService } from './email-verification.service.js';
import { SessionService } from './session.service.js';
import { TokenService } from './token.service.js';
import { toPublicUser, type IssuedAuth, type MembershipView, type PublicUser } from '#app/interfaces/auth/auth.types.js';
import { AccountPolicyService } from './account-policy.service.js';
import { MfaService, type MfaChallenge, type MfaCodeInput } from './mfa.service.js';
import { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';

export interface RegisterInput {
  organization?: string;
  planKey?: 'free' | 'starter' | 'growth' | 'enterprise';
  name: string;
  email: string;
  password: string;
}

export interface LoginInput {
  email: string;
  password: string;
  rememberMe?: boolean;
}

/** How long an unverified sign-up is kept before the cleanup job removes it. */
export const PENDING_SIGNUP_TTL_MS = 60 * 60_000;

export const RESEND_OTP_MESSAGE =
  'If the account exists and is not yet verified, a new verification code has been sent.';

export class AuthService {
  constructor(
    private readonly users: UserAccountRepository,
    private readonly sessions: SessionService,
    private readonly tokens: TokenService,
    private readonly emailVerification: EmailVerificationService,
    private readonly events: DomainEventsService,
    private readonly permissions: PermissionResolver,
    private readonly mfa?: MfaService,
    private readonly accountPolicy?: AccountPolicyService,
  ) {}

  async register(input: RegisterInput) {
    const existing = await this.users.findByEmail(input.email);
    // An earlier sign-up that never proved the address is replaced, so nobody can squat an email they don't
    // own. Its password, provider links and codes go with it; only the inbox owner can finish the new one.
    if (existing && !(await this.users.discardPendingSignup(existing.id))) throw emailTaken();

    let user: User;
    try {
      user = await this.users.create({
        name: input.name, email: input.email, passwordHash: await hashPassword(input.password),
        pendingOrganization: input.organization,
        pendingPlanKey: input.planKey ?? 'free',
        pendingUntil: new Date(Date.now() + PENDING_SIGNUP_TTL_MS),
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw emailTaken();
      throw err;
    }
    const otp = await this.emailVerification.issue(user, { enforceCooldown: false });
    return {
      user: toPublicUser(user),
      verificationRequired: true as const,
      otp,
    };
  }

  /** Verifies the OTP and signs the user in (creates a session). */
  async verifyEmail(email: string, code: string, meta: RequestMeta): Promise<IssuedAuth> {
    const user = await this.emailVerification.verify(email, code);
    return this.startSession(user, meta, false);
  }

  async resendOtp(email: string) {
    const user = await this.users.findByEmail(email);
    const cooldown = this.emailVerification.cooldownSeconds;
    const ttl = this.emailVerification.ttlSeconds;
    if (user && !user.emailVerifiedAt) {
      await this.emailVerification.issue(user); // may throw 429 OTP_RESEND_COOLDOWN
    }
    return { message: RESEND_OTP_MESSAGE, resendAvailableInSeconds: cooldown, expiresInSeconds: ttl };
  }

  /**
   * Password sign-in for callers that cannot handle a second step. Accounts with 2FA must use
   * `authenticate()` (what POST /auth/login does).
   */
  async login(input: LoginInput, meta: RequestMeta): Promise<IssuedAuth> {
    const result = await this.authenticate(input, meta);
    if ('mfaRequired' in result) {
      throw new UnauthorizedException({ message: 'Two-factor authentication required', code: 'MFA_REQUIRED' });
    }
    return result;
  }

  /** Checks the password; returns a session, or a 2FA challenge when the account has 2FA on. */
  async authenticate(input: LoginInput, meta: RequestMeta): Promise<IssuedAuth | MfaChallenge> {
    const user = await this.users.findByEmail(input.email);
    // Always run a hash comparison so response time does not reveal whether the email exists.
    const ok = await verifyPassword(input.password, user?.passwordHash ?? (await getDummyPasswordHash()));
    if (!user || !user.passwordHash || !ok) {
      if (user) {
        this.events.publish('auth.login_failed', null, { email: user.email, reason: 'invalid password' }, {
          actor: { type: 'user', id: user.id, label: user.email },
        });
      }
      throw new UnauthorizedException({ message: 'Invalid email or password', code: 'INVALID_CREDENTIALS' });
    }
    if (!user.emailVerifiedAt) {
      throw new ForbiddenException({
        message: 'Please verify your email address before signing in',
        code: 'EMAIL_NOT_VERIFIED',
        details: { email: user.email },
      });
    }
    // The password is known here only, so this is where older hashes are brought up to date.
    if (needsRehash(user.passwordHash)) await this.users.update(user.id, { passwordHash: await hashPassword(input.password) });
    if (user.mfaEnabledAt) return this.challenge(user, input.rememberMe ?? false, 'password');
    return this.startSession(user, meta, input.rememberMe ?? false, 'password');
  }

  /** Issues the 2FA step for an account whose first factor (password / OAuth) just succeeded. */
  challenge(user: User, rememberMe: boolean, method: string): Promise<MfaChallenge> {
    if (!this.mfa) throw new Error('MfaService is not available');
    return this.mfa.createChallenge(user.id, rememberMe, method);
  }

  /** Second step of a 2FA sign-in: a TOTP code or a recovery code. */
  async completeMfaLogin(mfaToken: string, input: MfaCodeInput, meta: RequestMeta): Promise<IssuedAuth> {
    if (!this.mfa) throw new Error('MfaService is not available');
    if (!input.code && !input.recoveryCode) {
      throw new BadRequestException({ message: 'Enter the code from your authenticator app or a recovery code', code: 'MFA_CODE_REQUIRED' });
    }
    const { user, rememberMe, method } = await this.mfa.completeChallenge(mfaToken, input);
    return this.startSession(user, meta, rememberMe, `${method} + 2FA`);
  }

  /**
   * Changes (or, for OAuth-only accounts, sets) the password. Enforces the platform policy plus the
   * strictest policy of the person's organizations, and signs out every other session.
   */
  async changePassword(userId: string, currentSessionId: string, input: { currentPassword?: string; newPassword: string }) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedException({ message: 'User no longer exists', code: 'UNAUTHENTICATED' });
    if (user.passwordHash) {
      if (!input.currentPassword || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
        throw new BadRequestException({ message: 'Your current password is incorrect', code: 'INVALID_CURRENT_PASSWORD' });
      }
      if (await verifyPassword(input.newPassword, user.passwordHash)) {
        throw new BadRequestException({ message: 'Choose a password different from your current one', code: 'PASSWORD_REUSED' });
      }
    }
    const errors = this.accountPolicy
      ? await this.accountPolicy.passwordErrors(input.newPassword, { id: user.id, email: user.email })
      : [];
    if (errors.length) throw new BadRequestException({ message: errors, code: 'WEAK_PASSWORD' });
    await this.users.update(user.id, { passwordHash: await hashPassword(input.newPassword), passwordChangedAt: new Date() });
    const revokedSessions = await this.sessions.revokeAll(user.id, 'REVOKE_OTHERS', currentSessionId || undefined);
    this.events.publish('auth.password_changed', null, {}, { actor: { type: 'user', id: user.id, label: user.email } });
    return { success: true, revokedSessions };
  }

  /** Rotates the refresh token and returns a fresh access token. */
  async refresh(rawRefreshToken: string, meta: RequestMeta): Promise<IssuedAuth> {
    const { session, refreshToken } = await this.sessions.rotate(rawRefreshToken, meta);
    const user = await this.users.findById(session.userId);
    if (!user) {
      await this.sessions.revokeFamily(session.id, 'USER_REVOKED');
      throw new UnauthorizedException({ message: 'Invalid refresh token', code: 'REFRESH_TOKEN_INVALID' });
    }
    return this.buildAuth(user, session, refreshToken);
  }

  async logout(sessionId: string): Promise<void> {
    await this.sessions.revokeFamily(sessionId, 'LOGOUT');
    this.events.publish('auth.logout', null, {});
  }

  async me(userId: string): Promise<{ user: PublicUser; memberships: MembershipView[] }> {
    const user = await this.users.findWithActiveMemberships(userId);
    if (!user) throw new UnauthorizedException({ message: 'User no longer exists', code: 'UNAUTHENTICATED' });
    const memberships = await Promise.all(
      user.memberships.map(async (m) => ({
        id: m.id,
        role: m.role,
        // Effective permissions (base role + custom roles + overrides), so the UI hides what the API refuses.
        permissions: [...(await this.permissions.forMember(m.organizationId, userId, m.role))].sort(),
        organization: {
          id: m.organization.id,
          name: m.organization.name,
          slug: m.organization.slug,
        },
        createdAt: m.createdAt,
      })),
    );
    return { user: toPublicUser(user), memberships };
  }

  /** Creates a session for an already-authenticated user (password, OTP, OAuth or 2FA). */
  async startSession(user: User, meta: RequestMeta, rememberMe: boolean, method = 'email code'): Promise<IssuedAuth> {
    const { session, refreshToken } = await this.sessions.create(user.id, meta, rememberMe);
    const lastLoginAt = new Date();
    await this.users.update(user.id, { lastLoginAt });
    this.events.publish('auth.login', null, { method, sessionId: session.id }, {
      actor: { type: 'user', id: user.id, label: user.email },
    });
    return this.buildAuth({ ...user, lastLoginAt }, session, refreshToken);
  }

  private async buildAuth(
    user: User,
    session: { id: string; expiresAt: Date; rememberMe: boolean },
    refreshToken: string,
  ): Promise<IssuedAuth> {
    const { accessToken, expiresIn } = await this.tokens.signAccessToken({
      sub: user.id,
      sid: session.id,
      email: user.email,
    });
    return {
      body: {
        accessToken,
        tokenType: 'Bearer',
        expiresIn,
        user: toPublicUser(user),
        session: { id: session.id, expiresAt: session.expiresAt, rememberMe: session.rememberMe },
      },
      refreshToken,
      rememberMe: session.rememberMe,
      refreshExpiresAt: session.expiresAt,
    };
  }
}

function emailTaken() {
  return new ConflictException({ message: 'An account with this email already exists', code: 'EMAIL_TAKEN' });
}
