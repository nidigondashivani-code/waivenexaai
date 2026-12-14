import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { BlockedIpsService } from './blocked-ips.service.js';
import { MemberSessionsService } from './member-sessions.service.js';
import { SecurityController } from './security.controller.js';
import { SecurityScoreService } from './security-score.service.js';
import { SecuritySettingsService } from './security-settings.service.js';
import { SsoLoginController } from './sso-login.controller.js';
import { SsoLoginService } from './sso-login.service.js';

/**
 * Foundation › Security: organization policies (2FA requirement, passwords, sessions, sign-in methods,
 * email domains, IP allowlist / blocklist, OIDC SSO configuration and sign-in), members' sessions and sign-in history, and the
 * security score. Personal 2FA enrolment and the 2FA sign-in step live in the auth module.
 */
@Module({
  imports: [AuthModule],
  controllers: [SecurityController, SsoLoginController],
  providers: [SecuritySettingsService, BlockedIpsService, MemberSessionsService, SecurityScoreService, SsoLoginService],
  exports: [SecuritySettingsService, SecurityScoreService],
})
export class SecurityModule {}
