import type { UpdateProfileDto } from '#app/dto/users/profile.dto.js';
import type { User } from '#app/prisma/generated/prisma/client.js';
import type { UserAccountRepository } from '#app/repositories/auth/user-account.repository.js';
import type { AuditService } from '#app/services/audit/audit.service.js';
import type { AuthService } from '#app/services/auth/auth.service.js';
import { UnauthorizedException } from '#app/utils/http-exceptions.js';

const audited = ({ id, name, firstName, lastName, phone, avatarUrl }: User) => ({ id, name, firstName, lastName, phone, avatarUrl });

/** The signed-in person's own account. */
export class ProfileService {
  constructor(
    private readonly users: UserAccountRepository,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /** The person with their organizations, role and effective permissions in each. */
  get(userId: string) {
    return this.auth.me(userId);
  }

  async update(userId: string, { name, ...dto }: UpdateProfileDto) {
    const before = await this.users.findById(userId);
    if (!before) throw new UnauthorizedException({ message: 'User no longer exists', code: 'UNAUTHENTICATED' });
    const part = (key: 'firstName' | 'lastName') => (dto[key] === undefined ? before[key] : dto[key]);
    const renamed = dto.firstName !== undefined || dto.lastName !== undefined;
    const fullName = name ?? (renamed ? [part('firstName'), part('lastName')].filter(Boolean).join(' ') : undefined);
    const after = await this.users.update(userId, { ...dto, ...(fullName ? { name: fullName } : {}) });
    await this.audit.updated('account', 'User', audited(before), audited(after), null);
    return this.auth.me(userId);
  }
}
