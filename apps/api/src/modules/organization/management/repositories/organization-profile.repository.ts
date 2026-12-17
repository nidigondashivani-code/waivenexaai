import { Injectable } from '@nestjs/common';
import { PrismaService } from '#database/prisma.service.js';
import type { Organization, Prisma } from '#database/generated/prisma/client.js';

/** Data access for the organization row (profile + localization). */
@Injectable()
export class OrganizationProfileRepository {
  constructor(private readonly prisma: PrismaService) {}

  findById(id: string): Promise<Organization | null> {
    return this.prisma.organization.findUnique({ where: { id } });
  }

  findBySlug(slug: string): Promise<Organization | null> {
    return this.prisma.organization.findUnique({ where: { slug } });
  }

  update(id: string, data: Prisma.OrganizationUpdateInput): Promise<Organization> {
    return this.prisma.organization.update({ where: { id }, data });
  }

  /** Cascades to workspaces, memberships and settings. */
  delete(id: string) {
    return this.prisma.organization.delete({ where: { id } });
  }
}
