import { Injectable } from '@nestjs/common';
import { PrismaService } from '#database/prisma.service.js';
import type { Prisma } from '#database/generated/prisma/client.js';

/** Data access for an organization's settings row (one per organization). */
@Injectable()
export class OrganizationSettingsRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(organizationId: string) {
    return this.prisma.organizationSettings.findUnique({ where: { organizationId } });
  }

  /** Creates the row from `create` the first time, otherwise applies `update`. */
  upsert(
    organizationId: string,
    create: Omit<Prisma.OrganizationSettingsUncheckedCreateInput, 'organizationId'>,
    update: Prisma.OrganizationSettingsUncheckedUpdateInput,
  ) {
    return this.prisma.organizationSettings.upsert({
      where: { organizationId },
      create: { organizationId, ...create },
      update,
    });
  }
}
