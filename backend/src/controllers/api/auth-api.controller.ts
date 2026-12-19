import type { Request, Response } from 'express';
import type {
  ChangePasswordDto, EmailOnlyDto, LoginDto, MfaLoginDto, RefreshDto, RegisterWithOrganizationDto, ResetPasswordDto, VerifyEmailDto,
} from '#app/dto/auth/auth.dto.js';
import { success } from '#app/helpers/envelope.js';
import { currentUser, validatedBody } from '#app/helpers/request.js';
import type { IssuedAuth } from '#app/interfaces/auth/auth.types.js';
import type { AuthService } from '#app/services/auth/auth.service.js';
import type { OrganizationSignupService } from '#app/services/auth/organization-signup.service.js';
import type { PasswordResetService } from '#app/services/auth/password-reset.service.js';
import type { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import type { SignupGuardService } from '#app/services/auth/signup-guard.service.js';
import { UnauthorizedException } from '#app/utils/http-exceptions.js';
import { getRequestMeta } from '#app/utils/request-meta.js';

type Me = Awaited<ReturnType<AuthService['me']>>;

/** The account, its first organization, and the role and permissions held there. */
const account = ({ user, memberships }: Me) => ({
  user,
  organization: memberships[0]?.organization ?? null,
  role: memberships[0]?.role ?? null,
  permissions: memberships[0]?.permissions ?? [],
  memberships,
});

/** /api/auth: the same accounts and sessions as /api/v1/auth, in the `{ success, message, data }` format. */
export class AuthApiController {
  constructor(
    private readonly auth: AuthService,
    private readonly organizationSignup: OrganizationSignupService,
    private readonly signup: SignupGuardService,
    private readonly passwordReset: PasswordResetService,
    private readonly cookie: RefreshCookieService,
  ) {}

  private async sendSession(res: Response, issued: IssuedAuth, message: string): Promise<void> {
    const me = await this.auth.me(issued.body.user.id);
    this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
    const { session, tokenType, expiresIn } = issued.body;
    success(res, 200, message, { ...account(me), session, tokenType, expiresIn }, { token: issued.body.accessToken, refreshToken: issued.refreshToken });
  }

  register = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<RegisterWithOrganizationDto>(req);
    await this.signup.limit(dto.email, 'send');
    this.signup.checkPassword(dto);
    success(res, 201, 'Account created. Enter the code sent to your email address.', await this.organizationSignup.register(dto));
  };

  verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<VerifyEmailDto>(req);
    await this.signup.limit(dto.email, 'verify');
    await this.sendSession(res, await this.organizationSignup.verifyEmail(dto.email, dto.code, getRequestMeta(req)), 'Email address verified.');
  };

  resendOtp = async (req: Request, res: Response): Promise<void> => {
    const { email } = validatedBody<EmailOnlyDto>(req);
    await this.signup.limit(email, 'send');
    const { message, ...data } = await this.auth.resendOtp(email);
    success(res, 200, message, data);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.auth.authenticate(validatedBody<LoginDto>(req), getRequestMeta(req));
    if ('mfaRequired' in result) return success(res, 200, 'Enter the code from your authenticator app.', result);
    await this.sendSession(res, result, 'Signed in.');
  };

  loginMfa = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<MfaLoginDto>(req);
    await this.sendSession(res, await this.auth.completeMfaLogin(dto.mfaToken, dto, getRequestMeta(req)), 'Signed in.');
  };

  /** Takes the refresh token from the httpOnly cookie, or from the body for clients without cookies. */
  refresh = async (req: Request, res: Response): Promise<void> => {
    const token = this.cookie.read(req) ?? validatedBody<RefreshDto>(req).refreshToken;
    if (!token) throw new UnauthorizedException({ message: 'Missing refresh token', code: 'REFRESH_TOKEN_MISSING' });
    try {
      await this.sendSession(res, await this.auth.refresh(token, getRequestMeta(req)), 'Session refreshed.');
    } catch (err) {
      this.cookie.clear(res);
      throw err;
    }
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    await this.auth.logout(currentUser(req).sessionId);
    this.cookie.clear(res);
    success(res, 200, 'Signed out.', null);
  };

  me = async (req: Request, res: Response): Promise<void> => {
    success(res, 200, 'Current account.', account(await this.auth.me(currentUser(req).id)));
  };

  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const { message, ...data } = await this.passwordReset.request(validatedBody<EmailOnlyDto>(req).email);
    success(res, 200, message, Object.keys(data).length ? data : null);
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<ResetPasswordDto>(req);
    await this.passwordReset.reset(dto.token, dto.password);
    success(res, 200, 'Password changed. Sign in with your new password.', null);
  };

  changePassword = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const { revokedSessions } = await this.auth.changePassword(user.id, user.sessionId, validatedBody<ChangePasswordDto>(req));
    success(res, 200, 'Password changed. Other sessions were signed out.', { revokedSessions });
  };
}
