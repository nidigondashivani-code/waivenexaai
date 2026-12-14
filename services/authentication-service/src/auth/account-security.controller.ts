import { Body, Controller, ForbiddenException, Get, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator.js';
import { AuthThrottle } from '../common/decorators/auth-throttle.decorator.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ErrorResponseDto } from './dto/auth-responses.dto.js';
import { ChangePasswordDto, DisableMfaDto, MfaCodeDto } from './dto/account-security.dto.js';
import { AccountPolicyService } from './account-policy.service.js';
import { AuthService } from './auth.service.js';
import { MfaService } from './mfa/mfa.service.js';

/**
 * The signed-in person's own account security: password, two-factor authentication and the
 * organization policies that apply to them. Acts on the caller only, so no organization permission.
 */
@ApiTags('account security')
@ApiBearerAuth()
@ApiResponse({ status: 400, type: ErrorResponseDto })
@Controller('auth')
export class AccountSecurityController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly mfa: MfaService,
    private readonly policy: AccountPolicyService,
  ) {}

  @Get('security')
  @ApiOperation({ summary: 'My account security: 2FA state, password age / expiry and the policies that apply to me' })
  async overview(@CurrentUser() user: AuthUser) {
    const [row, policy, mfa] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({ where: { id: user.id } }),
      this.policy.forUser(user.id),
      this.mfa.status(user.id),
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

  @Post('password')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change my password (or set one on an OAuth-only account); signs out my other sessions' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'INVALID_CURRENT_PASSWORD / WEAK_PASSWORD / PASSWORD_REUSED' })
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto) {
    requireSession(user);
    return this.auth.changePassword(user.id, user.sessionId, dto);
  }

  @Get('mfa')
  @ApiOperation({ summary: 'My two-factor authentication status' })
  mfaStatus(@CurrentUser() user: AuthUser) {
    return this.mfa.status(user.id);
  }

  @Post('mfa/setup')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Start 2FA enrolment: returns the TOTP secret and otpauth:// URL (render as a QR code)' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'MFA_ALREADY_ENABLED' })
  setup(@CurrentUser() user: AuthUser) {
    requireSession(user);
    return this.mfa.setup(user.id);
  }

  @Post('mfa/enable')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm enrolment with a code; returns 10 single-use recovery codes (shown once)' })
  enable(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto) {
    requireSession(user);
    return this.mfa.enable(user.id, dto.code);
  }

  @Post('mfa/disable')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Turn 2FA off (confirm with the password, a code or a recovery code)' })
  disable(@CurrentUser() user: AuthUser, @Body() dto: DisableMfaDto) {
    requireSession(user);
    return this.mfa.disable(user.id, dto);
  }

  @Post('mfa/recovery-codes')
  @AuthThrottle()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Replace my recovery codes (requires a current code)' })
  regenerate(@CurrentUser() user: AuthUser, @Body() dto: MfaCodeDto) {
    requireSession(user);
    return this.mfa.regenerateRecoveryCodes(user.id, dto.code);
  }
}

/** Credential changes need an interactive session, never a personal access token. */
function requireSession(user: AuthUser) {
  if (!user.sessionId) {
    throw new ForbiddenException({ message: 'Sign in to change your account security', code: 'USER_SESSION_REQUIRED' });
  }
}
