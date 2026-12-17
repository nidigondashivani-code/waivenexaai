import { Module } from '@nestjs/common';
import { AuthModule } from '#modules/auth/auth.module.js';
import { UsersLookupController } from './controllers/users-lookup.controller.js';
import { UsersController } from './controllers/users.controller.js';
import { InvitationsController } from './controllers/invitations.controller.js';
import { UsersRepository } from './models/repositories/users.repository.js';
import { UsersService } from './services/users.service.js';
import { InvitationsService } from './services/invitations.service.js';
import { InvitationsRepository } from './models/repositories/invitations.repository.js';

/**
 * Foundation › Users: member directory, invitations, admin-created accounts, roles, CSV import/export.
 * UsersLookupController stays first so `/users/lookup` is matched before `/users/:userId`.
 * PasswordResetService / RefreshCookieService come from AuthModule (imported) so
 * admin-triggered resets and invitation sign-ins use exactly the same flows (AuthModule supplies
 * SessionService and AuthService).
 */
@Module({
  imports: [AuthModule],
  controllers: [UsersLookupController, UsersController, InvitationsController],
  providers: [UsersRepository, InvitationsRepository, UsersService, InvitationsService],
  exports: [UsersService],
})
export class UsersModule {}
