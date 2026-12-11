import { Module, OnModuleInit } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AppConfigService } from '../config/app-config.service.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { EmailVerificationService } from './email-verification.service.js';
import { PasswordResetService } from './password-reset.service.js';
import { RefreshCookieService } from './refresh-cookie.service.js';
import { SessionService } from './session.service.js';
import { SessionsController } from './sessions.controller.js';
import { TokenService } from './token.service.js';
import { JwtStrategy } from './strategies/jwt.strategy.js';
import { OAuthController } from './oauth/oauth.controller.js';
import { OAuthGuard } from './oauth/oauth.guard.js';
import { OAuthService } from './oauth/oauth.service.js';
import { registerOAuthStrategies } from './oauth/oauth.strategies.js';

@Module({
  imports: [PassportModule.register({ session: false }), JwtModule.register({})],
  controllers: [AuthController, SessionsController, OAuthController],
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
  ],
  exports: [AuthService, SessionService, TokenService],
})
export class AuthModule implements OnModuleInit {
  constructor(private readonly config: AppConfigService) {}

  onModuleInit(): void {
    registerOAuthStrategies(this.config);
  }
}
