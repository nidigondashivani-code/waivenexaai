import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';

/** Data access for the organization's AI defaults (stored on OrganizationSettings). */
@Injectable()
export class SettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByOrganization(organizationId: string) {
    return this.prisma.organizationSettings.findUnique({ where: { organizationId } });
  }

  upsert(organizationId: string, patch: Record<string, unknown>) {
    return this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...patch },
      update: patch,
    });
  }
}
