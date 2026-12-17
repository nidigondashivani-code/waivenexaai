import { Module, OnModuleInit } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AppConfigService } from '../config/app-config.service.js';
import { AuthController } from './controllers/auth.controller.js';
import { AuthService } from './services/auth.service.js';
import { EmailVerificationService } from './services/email-verification.service.js';
import { PasswordResetService } from './services/password-reset.service.js';
import { RefreshCookieService } from './services/refresh-cookie.service.js';
import { SessionService } from './services/session.service.js';
import { SessionsController } from './controllers/sessions.controller.js';
import { TokenService } from './services/token.service.js';
import { AccountPolicyService } from './services/account-policy.service.js';
import { AccountSecurityController } from './controllers/account-security.controller.js';
import { MfaService } from './services/mfa.service.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { OAuthController } from './controllers/oauth.controller.js';
import { OAuthGuard } from './guards/oauth.guard.js';
import { OAuthService } from './services/oauth.service.js';
import { registerOAuthStrategies } from './strategies/oauth.strategies.js';
import { OAuthAccountRepository } from './repositories/oauth-account.repository.js';
import { AccountSecurityService } from './services/account-security.service.js';
import { UserAccountRepository } from './repositories/user-account.repository.js';
import { SessionRepository } from './repositories/session.repository.js';
import { EmailVerificationRepository } from './repositories/email-verification.repository.js';
import { PasswordResetRepository } from './repositories/password-reset.repository.js';
import { AccountPolicyRepository } from './repositories/account-policy.repository.js';

@Module({
  imports: [PassportModule.register({ session: false }), JwtModule.register({})],
  controllers: [AuthController, SessionsController, OAuthController, AccountSecurityController],
  providers: [
    AuthService,
    TokenService,
    SessionService,
    EmailVerificationService,
    PasswordResetService,
    RefreshCookieService,
    JwtStrategy,
    OAuthService,
    OAuthGuard,
    MfaService,
    AccountPolicyService,
    AccountSecurityService,
    UserAccountRepository,
    SessionRepository,
    EmailVerificationRepository,
    PasswordResetRepository,
    AccountPolicyRepository,
    OAuthAccountRepository,
  ],
  exports: [AuthService, SessionService, TokenService, MfaService, AccountPolicyService, RefreshCookieService, PasswordResetService],
})
export class AuthModule implements OnModuleInit {
  constructor(private readonly config: AppConfigService) {}

  onModuleInit(): void {
    registerOAuthStrategies(this.config);
  }
}
