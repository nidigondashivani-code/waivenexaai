import type { PlatformRole } from '#app/prisma/generated/prisma/enums.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';

/** Data access for `npm run db:seed`. */
export class SeedRepository {
  constructor(private readonly prisma: PrismaService) {}

  organizationsWithoutRole(key: string) {
    return this.prisma.organization.findMany({ where: { roles: { none: { key } } }, select: { id: true } });
  }

  createRoles(data: { organizationId: string; key: string; name: string; description: string; color: string; permissions: string[] }[]) {
    return this.prisma.role.createMany({ data, skipDuplicates: true });
  }

  /** How many verified accounts have this address (0 or 1) and now hold the platform role. */
  async setPlatformRole(email: string, platformRole: PlatformRole): Promise<number> {
    const { count } = await this.prisma.user.updateMany({ where: { email, emailVerifiedAt: { not: null } }, data: { platformRole } });
    return count;
  }
}
