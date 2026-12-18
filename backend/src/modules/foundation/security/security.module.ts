import { Module } from '@nestjs/common';
import { AuthModule } from '#modules/auth/auth.module.js';
import { BlockedIpsService } from './services/blocked-ips.service.js';
import { MemberSessionsService } from './services/member-sessions.service.js';
import { SecurityController } from './controllers/security.controller.js';
import { SecurityScoreService } from './services/security-score.service.js';
import { SecurityRepository } from './models/repositories/security.repository.js';
import { SecuritySettingsService } from './services/security-settings.service.js';
import { SsoLoginController } from './controllers/sso-login.controller.js';
import { SsoLoginService } from './services/sso-login.service.js';

/**
 * Foundation › Security: organization policies (2FA requirement, passwords, sessions, sign-in methods,
 * email domains, IP allowlist / blocklist, OIDC SSO configuration and sign-in), members' sessions and sign-in history, and the
 * security score. Personal 2FA enrolment and the 2FA sign-in step live in the auth module.
 */
@Module({
  imports: [AuthModule],
  controllers: [SecurityController, SsoLoginController],
  providers: [SecurityRepository, SecuritySettingsService, BlockedIpsService, MemberSessionsService, SecurityScoreService, SsoLoginService],
  exports: [SecuritySettingsService, SecurityScoreService],
})
export class SecurityModule {}
