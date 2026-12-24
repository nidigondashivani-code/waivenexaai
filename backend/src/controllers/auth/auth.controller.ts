import { UnauthorizedException } from '#app/utils/http-exceptions.js';
import { validatedBody, currentUser } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { getRequestMeta } from '#app/utils/request-meta.js';
import { scorePassword } from '#app/utils/password/password-strength.js';
import { AuthService } from '#app/services/auth/auth.service.js';
import { PasswordResetService } from '#app/services/auth/password-reset.service.js';
import { SignupGuardService } from '#app/services/auth/signup-guard.service.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import type { AuthResponse, IssuedAuth } from '#app/interfaces/auth/auth.types.js';
import type { EmailOnlyDto, LoginDto, MfaLoginDto, RegisterDto, ResetPasswordDto, VerifyEmailDto } from '#app/dto/auth/auth.dto.js';
import { PasswordStrengthDto } from '#app/dto/auth/password-strength.dto.js';

export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly signup: SignupGuardService,
    private readonly passwordReset: PasswordResetService,
    private readonly cookie: RefreshCookieService,
  ) {}

  private send(res: Response, issued: IssuedAuth): AuthResponse {
    this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
    return issued.body;
  }

  /** Create an account (unverified) and email a 4-digit OTP */
  register = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<RegisterDto>(req);
    await this.signup.limit(dto.email, 'send');
    this.signup.checkPassword(dto);
    return reply(res, 201, await this.auth.register(dto));
  };

  /** Verify email with the OTP; signs the user in (sets refresh cookie) */
  verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<VerifyEmailDto>(req);
    await this.signup.limit(dto.email, 'verify');
    return reply(res, 200, this.send(res, await this.auth.verifyEmail(dto.email, dto.code, getRequestMeta(req))));
  };

  /** Send a new OTP (60s cooldown). Generic response to prevent enumeration. */
  resendOtp = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<EmailOnlyDto>(req);
    await this.signup.limit(dto.email, 'send');
    return reply(res, 200, await this.auth.resendOtp(dto.email));
  };

  /** Email/password login. Sets the httpOnly refresh cookie. */
  login = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<LoginDto>(req);
    const result = await this.auth.authenticate(dto, getRequestMeta(req));
    return reply(res, 200, 'mfaRequired' in result ? result : this.send(res, result));
  };

  /** Super Admin login: never sets a persistent refresh cookie so closing the tab or switching devices requires signing in again. */
  platformLogin = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<LoginDto>(req);
    const result = await this.auth.authenticate(dto, getRequestMeta(req));
    this.cookie.clear(res);
    return reply(res, 200, 'mfaRequired' in result ? result : result.body);
  };

  /** Second sign-in step: a TOTP code or a recovery code for the mfaToken. Sets the refresh cookie. */
  loginMfa = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<MfaLoginDto>(req);
    return reply(res, 200, this.send(res, await this.auth.completeMfaLogin(dto.mfaToken, dto, getRequestMeta(req))));
  };

  /** Rotate the refresh cookie and get a new access token */
  refresh = async (req: Request, res: Response): Promise<void> => {
    const raw = this.cookie.read(req);
    if (!raw) {
      throw new UnauthorizedException({ message: 'Missing refresh token', code: 'REFRESH_TOKEN_MISSING' });
    }
    try {
      return reply(res, 200, this.send(res, await this.auth.refresh(raw, getRequestMeta(req))));
    } catch (err) {
      this.cookie.clear(res);
      throw err;
    }
  };

  /** Revoke the current session and clear the refresh cookie */
  logout = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    await this.auth.logout(user.sessionId);
    this.cookie.clear(res);
    return reply(res, 200, { success: true });
  };

  /** Current user and organization memberships */
  me = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, await this.auth.me(user.id));
  };

  /** Email a single-use reset link (always returns the same message) */
  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<EmailOnlyDto>(req);
    return reply(res, 200, await this.passwordReset.request(dto.email));
  };

  /** Set a new password with the reset token; revokes all sessions */
  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<ResetPasswordDto>(req);
    return reply(res, 200, await this.passwordReset.reset(dto.token, dto.password));
  };

  /** Score a password (0–4) with the same policy the server enforces */
  passwordStrength = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<PasswordStrengthDto>(req);
    return reply(res, 200, scorePassword(dto.password, { email: dto.email, userInputs: dto.name ? [dto.name] : [] }));
  };
}
