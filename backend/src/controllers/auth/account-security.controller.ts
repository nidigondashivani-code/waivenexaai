import { ForbiddenException } from '#app/utils/http-exceptions.js';
import type { AuthUser } from '#app/types/auth-user.js';
import { currentUser, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import type { ChangePasswordDto } from '#app/dto/auth/auth.dto.js';
import { DisableMfaDto, MfaCodeDto } from '#app/dto/auth/account-security.dto.js';
import { AccountSecurityService } from '#app/services/auth/account-security.service.js';
import { AuthService } from '#app/services/auth/auth.service.js';
import { MfaService } from '#app/services/auth/mfa.service.js';

/**
 * The signed-in person's own account security: password, two-factor authentication and the
 * organization policies that apply to them. Acts on the caller only, so no organization permission.
 */
export class AccountSecurityController {
  constructor(
    private readonly security: AccountSecurityService,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
  ) {}

  /** My account security: 2FA state, password age / expiry and the policies that apply to me */
  overview = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, await this.security.overview(user.id));
  };

  /** Change my password (or set one on an OAuth-only account); signs out my other sessions */
  changePassword = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<ChangePasswordDto>(req);
    requireSession(user);
    return reply(res, 200, await this.auth.changePassword(user.id, user.sessionId, dto));
  };

  /** My two-factor authentication status */
  mfaStatus = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, await this.mfa.status(user.id));
  };

  /** Start 2FA enrolment: returns the TOTP secret and otpauth:// URL (render as a QR code) */
  setup = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    requireSession(user);
    return reply(res, 200, await this.mfa.setup(user.id));
  };

  /** Confirm enrolment with a code; returns 10 single-use recovery codes (shown once) */
  enable = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<MfaCodeDto>(req);
    requireSession(user);
    return reply(res, 200, await this.mfa.enable(user.id, dto.code));
  };

  /** Turn 2FA off (confirm with the password, a code or a recovery code) */
  disable = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<DisableMfaDto>(req);
    requireSession(user);
    return reply(res, 200, await this.mfa.disable(user.id, dto));
  };

  /** Replace my recovery codes (requires a current code) */
  regenerate = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const dto = validatedBody<MfaCodeDto>(req);
    requireSession(user);
    return reply(res, 200, await this.mfa.regenerateRecoveryCodes(user.id, dto.code));
  };
}

/** Credential changes need an interactive session, never a personal access token. */
function requireSession(user: AuthUser) {
  if (!user.sessionId) {
    throw new ForbiddenException({ message: 'Sign in to change your account security', code: 'USER_SESSION_REQUIRED' });
  }
}
