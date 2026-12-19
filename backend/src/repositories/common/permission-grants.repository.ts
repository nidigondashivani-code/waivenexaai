import { PrismaService } from '#app/prisma/prisma.service.js';

/** Custom-role assignments and per-user permission overrides, read by PermissionResolver. */
export class PermissionGrantsRepository {
  constructor(private readonly prisma: PrismaService) {}

  roleAssignments(organizationId: string, userId: string) {
    return this.prisma.userRole.findMany({
      where: { organizationId, userId },
      include: { role: { select: { permissions: true } } },
    });
  }

  overrides(organizationId: string, userId: string) {
    return this.prisma.userPermission.findMany({ where: { organizationId, userId } });
  }
}
