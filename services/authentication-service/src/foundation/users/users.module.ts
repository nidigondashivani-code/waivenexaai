import { Module } from '@nestjs/common';
import { AuthModule } from '../../auth/auth.module.js';
import { PasswordResetService } from '../../auth/password-reset.service.js';
import { RefreshCookieService } from '../../auth/refresh-cookie.service.js';
import { UsersLookupController } from './users-lookup.controller.js';
import { UsersController } from './users.controller.js';
import { InvitationsController } from './invitations.controller.js';
import { UsersRepository } from './users.repository.js';
import { UsersService } from './users.service.js';
import { InvitationsService } from './invitations.service.js';

/**
 * Foundation › Users: member directory, invitations, admin-created accounts, roles, CSV import/export.
 * UsersLookupController stays first so `/users/lookup` is matched before `/users/:userId`.
 * PasswordResetService / RefreshCookieService are the auth module's own classes, provided here so
 * admin-triggered resets and invitation sign-ins use exactly the same flows (AuthModule supplies
 * SessionService and AuthService).
 */
@Module({
  imports: [AuthModule],
  controllers: [UsersLookupController, UsersController, InvitationsController],
  providers: [UsersRepository, UsersService, InvitationsService, PasswordResetService, RefreshCookieService],
  exports: [UsersService],
})
export class UsersModule {}
