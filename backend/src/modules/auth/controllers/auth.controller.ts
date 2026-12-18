import { BadRequestException as InvalidSignup, HttpException as RateLimitError } from '@nestjs/common';
import { RedisThrottlerStorage } from '#common/services/cache/redis-throttler.storage.js';
import { createHash } from 'node:crypto';
import { checkPasswordPolicy } from '#common/services/password/password-policy.js';
import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCookieAuth,
  ApiOkResponse,
  ApiCreatedResponse,
  ApiOperation,
  ApiTags,
  ApiResponse,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Public } from '#common/controllers/decorators/public.decorator.js';
import { CurrentUser, type AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { AuthThrottle } from '#common/controllers/decorators/auth-throttle.decorator.js';
import { getRequestMeta } from '#common/controllers/http/request-meta.js';
import { scorePassword } from '#common/services/password/password-strength.js';
import { AuthService } from '../services/auth.service.js';
import { PasswordResetService } from '../services/password-reset.service.js';
import { RefreshCookieService } from '../services/refresh-cookie.service.js';
import type { AuthResponse, IssuedAuth } from '../models/interfaces/auth.types.js';
import type { MfaChallenge } from '../services/mfa.service.js';
import { MfaLoginDto } from '../models/dto/account-security.dto.js';
import {
  EmailOnlyDto,
  LoginDto,
  PasswordStrengthDto,
  RegisterDto,
  ResetPasswordDto,
  VerifyEmailDto,
} from '../models/dto/auth.dto.js';
import {
  AuthResponseDto,
  ErrorResponseDto,
  MeResponseDto,
  MessageResponseDto,
  PasswordStrengthResponseDto,
  RegisterResponseDto,
  ResendOtpResponseDto,
  SuccessResponseDto,
} from '../models/dto/auth-responses.dto.js';
import { UnauthorizedException } from '@nestjs/common';

@ApiTags('auth')
@ApiResponse({ status: 400, type: ErrorResponseDto, description: 'Validation / business error' })
@ApiResponse({ status: 429, type: ErrorResponseDto, description: 'Rate limited' })
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly limits: RedisThrottlerStorage,
    private readonly passwordReset: PasswordResetService,
    private readonly cookie: RefreshCookieService,
  ) {}

  private async limit(email: string, action: 'send' | 'verify') {
    const key = createHash('sha256').update(email).digest('hex');
    const window = 15 * 60_000;
    const result = await this.limits.increment(action + ':' + key, window, action === 'send' ? 5 : 15, window, 'registration');
    if (result.isBlocked) throw new RateLimitError({code: 'OTP_RATE_LIMIT', message: 'Too many attempts. Try again later.'}, 429);
  }

  private send(res: Response, issued: IssuedAuth): AuthResponse {
    this.cookie.set(res, issued.refreshToken, issued.rememberMe, issued.refreshExpiresAt);
    return issued.body;
  }

  @Public()
  @AuthThrottle()
  @Post('register')
  @ApiOperation({ summary: 'Create an account (unverified) and email a 4-digit OTP' })
  @ApiCreatedResponse({ type: RegisterResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'EMAIL_TAKEN' })
  async register(@Body() dto: RegisterDto) {
    await this.limit(dto.email, 'send');
    if (dto.password !== dto.confirmPassword) {
      throw new InvalidSignup({ code: 'VALIDATION_FAILED', message: ['Passwords do not match.'] });
    }
    // Beyond the form's rules, the API also refuses passwords from the common-password list.
    if (!checkPasswordPolicy(dto.password, { email: dto.email }).checks.notCommon) {
      throw new InvalidSignup({ code: 'WEAK_PASSWORD', message: 'This password is too common. Choose a less predictable one.' });
    }
    return this.auth.register(dto);
  }

  @Public()
  @AuthThrottle()
  @Post(['verify-email', 'verify-otp'])
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Verify email with the OTP; signs the user in (sets refresh cookie)' })
  @ApiOkResponse({ type: AuthResponseDto })
  async verifyEmail(@Body() dto: VerifyEmailDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    await this.limit(dto.email, 'verify');
    return this.send(res, await this.auth.verifyEmail(dto.email, dto.code, getRequestMeta(req)));
  }

  @Public()
  @AuthThrottle()
  @Post('resend-otp')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Send a new OTP (60s cooldown). Generic response to prevent enumeration.' })
  @ApiOkResponse({ type: ResendOtpResponseDto })
  async resendOtp(@Body() dto: EmailOnlyDto) {
    await this.limit(dto.email, 'send');
    return this.auth.resendOtp(dto.email);
  }

  @Public()
  @AuthThrottle()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Email/password login. Sets the httpOnly refresh cookie.',
    description:
      'Accounts with two-factor authentication get `{ mfaRequired: true, mfaToken, expiresIn }` instead of tokens; ' +
      'complete the sign-in with POST /auth/login/mfa.',
  })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'INVALID_CREDENTIALS' })
  @ApiResponse({ status: 403, type: ErrorResponseDto, description: 'EMAIL_NOT_VERIFIED' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse | MfaChallenge> {
    const result = await this.auth.authenticate(dto, getRequestMeta(req));
    return 'mfaRequired' in result ? result : this.send(res, result);
  }

  @Public()
  @AuthThrottle()
  @Post('login/mfa')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Second sign-in step: a TOTP code or a recovery code for the mfaToken. Sets the refresh cookie.' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'MFA_CODE_INVALID / MFA_TOKEN_INVALID' })
  async loginMfa(@Body() dto: MfaLoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.send(res, await this.auth.completeMfaLogin(dto.mfaToken, dto, getRequestMeta(req)));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiCookieAuth('refresh-cookie')
  @ApiOperation({ summary: 'Rotate the refresh cookie and get a new access token' })
  @ApiOkResponse({ type: AuthResponseDto })
  @ApiResponse({ status: 401, type: ErrorResponseDto, description: 'REFRESH_TOKEN_* / SESSION_*' })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const raw = this.cookie.read(req);
    if (!raw) {
      throw new UnauthorizedException({ message: 'Missing refresh token', code: 'REFRESH_TOKEN_MISSING' });
    }
    try {
      return this.send(res, await this.auth.refresh(raw, getRequestMeta(req)));
    } catch (err) {
      this.cookie.clear(res);
      throw err;
    }
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current session and clear the refresh cookie' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async logout(@CurrentUser() user: AuthUser, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(user.sessionId);
    this.cookie.clear(res);
    return { success: true };
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Current user and organization memberships' })
  @ApiOkResponse({ type: MeResponseDto })
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Public()
  @AuthThrottle()
  @Post('forgot-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Email a single-use reset link (always returns the same message)' })
  @ApiOkResponse({ type: MessageResponseDto })
  forgotPassword(@Body() dto: EmailOnlyDto) {
    return this.passwordReset.request(dto.email);
  }

  @Public()
  @AuthThrottle()
  @Post('reset-password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Set a new password with the reset token; revokes all sessions' })
  @ApiOkResponse({ type: MessageResponseDto })
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.passwordReset.reset(dto.token, dto.password);
  }

  @Public()
  @Post('password-strength')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Score a password (0–4) with the same policy the server enforces' })
  @ApiOkResponse({ type: PasswordStrengthResponseDto })
  passwordStrength(@Body() dto: PasswordStrengthDto) {
    return scorePassword(dto.password, { email: dto.email, userInputs: dto.name ? [dto.name] : [] });
  }
}
