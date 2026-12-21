import type { PlatformRole } from '#app/prisma/generated/prisma/enums.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import type { Prisma } from '#app/prisma/generated/prisma/client.js';

/** Data access for `npm run db:seed`. */
export class SeedRepository {
  constructor(private readonly prisma: PrismaService) {}

  organizationsWithoutRole(key: string) {
    return this.prisma.organization.findMany({ where: { roles: { none: { key } } }, select: { id: true } });
  }

  createRoles(data: { organizationId: string; key: string; name: string; description: string; color: string; permissions: string[] }[]) {
    return this.prisma.role.createMany({ data, skipDuplicates: true });
  }

  /** Organizations without a single lead, each with the owner who gets the sample data. */
  async organizationsWithoutLeads(): Promise<{ id: string; ownerId: string }[]> {
    const rows = await this.prisma.organization.findMany({
      where: { leads: { none: {} } },
      select: { id: true, memberships: { where: { role: 'OWNER', status: 'ACTIVE' }, select: { userId: true }, orderBy: { createdAt: 'asc' }, take: 1 } },
    });
    return rows.flatMap((o) => (o.memberships[0] ? [{ id: o.id, ownerId: o.memberships[0].userId }] : []));
  }

  async createLead(data: Prisma.LeadUncheckedCreateInput, activity: string) {
    const lead = await this.prisma.lead.create({ data });
    await this.prisma.leadActivity.create({ data: { organizationId: lead.organizationId, leadId: lead.id, userId: lead.createdById, type: 'CREATED', description: activity } });
    return lead;
  }

  createTasks(data: Prisma.TaskCreateManyInput[]) {
    return this.prisma.task.createMany({ data });
  }

  /** How many verified accounts have this address (0 or 1) and now hold the platform role. */
  async setPlatformRole(email: string, platformRole: PlatformRole): Promise<number> {
    const { count } = await this.prisma.user.updateMany({ where: { email, emailVerifiedAt: { not: null } }, data: { platformRole } });
    return count;
  }
}
