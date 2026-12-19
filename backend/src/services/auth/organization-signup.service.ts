import type { RequestMeta } from '#app/utils/request-meta.js';
import type { IssuedAuth } from '#app/interfaces/auth/auth.types.js';
import type { RegisterWithOrganizationDto } from '#app/dto/auth/auth.dto.js';
import type { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import type { OrganizationsService } from '#app/services/organizations/organizations.service.js';
import type { AuthService } from './auth.service.js';

/**
 * Sign-up that names its organization up front (POST /api/auth/register). The organization is created
 * when the email address is verified, so an unproven address can never own one. The web app does not
 * use this: its onboarding wizard creates the organization.
 */
export class OrganizationSignupService {
  constructor(
    private readonly auth: AuthService,
    private readonly organizations: OrganizationsService,
    private readonly users: UserAccountRepository,
  ) {}

  async register({ organizationName, ...input }: RegisterWithOrganizationDto) {
    if (organizationName) await this.organizations.assertNameAvailable(organizationName);
    return this.auth.register({ ...input, organization: organizationName ?? input.organization });
  }

  async verifyEmail(email: string, code: string, meta: RequestMeta): Promise<IssuedAuth> {
    const requested = (await this.users.findByEmail(email))?.pendingOrganization?.trim();
    const issued = await this.auth.verifyEmail(email, code, meta);
    if (requested && requested.length >= 2) await this.organizations.create(issued.body.user.id, { name: requested });
    return issued;
  }
}
