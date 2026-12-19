import type { Container } from '#app/container/index.js';
import { ENVELOPE_PREFIX } from '#app/constants/api.js';
import { AuthApiController } from '#app/controllers/api/auth-api.controller.js';
import { OrganizationsApiController } from '#app/controllers/api/organizations-api.controller.js';
import { UsersApiController } from '#app/controllers/api/users-api.controller.js';
import type { RouteGuards } from '#app/middleware/index.js';
import type { MountedRoutes } from '#app/routes/index.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';
import { authApiRoutes } from './auth.routes.js';
import { organizationsApiRoutes } from './organizations.routes.js';
import { usersApiRoutes } from './users.routes.js';

/** The /api endpoints: accounts and organizations in the `{ success, message, data }` format. */
export function envelopeRoutes({ config, services: s }: Container, guards: RouteGuards): MountedRoutes[] {
  const cookie = new RefreshCookieService(config, ENVELOPE_PREFIX);
  const auth = new AuthApiController(s.authService, s.organizationSignupService, s.signupGuardService, s.passwordResetService, cookie);
  const organizations = new OrganizationsApiController(s.organizationsService, s.organizationProfileService);
  return [
    { path: '/auth', router: authApiRoutes(auth, guards) },
    { path: '/organizations', router: organizationsApiRoutes(organizations, guards) },
    { path: '/users', router: usersApiRoutes(new UsersApiController(s.profileService), guards) },
  ];
}
