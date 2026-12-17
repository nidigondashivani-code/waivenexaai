import { Injectable } from '@nestjs/common';
import { PrismaService } from '#database/prisma.service.js';
import type { Prisma } from '#database/generated/prisma/client.js';

/** Data access for an organization's branding row (one per organization). */
@Injectable()
export class BrandingRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(organizationId: string) {
    return this.prisma.organizationBranding.findUnique({ where: { organizationId } });
  }

  /** Creates the row from `create` the first time, otherwise applies `update`. */
  upsert(
    organizationId: string,
    create: Omit<Prisma.OrganizationBrandingUncheckedCreateInput, 'organizationId'>,
    update: Prisma.OrganizationBrandingUncheckedUpdateInput,
  ) {
    return this.prisma.organizationBranding.upsert({
      where: { organizationId },
      create: { organizationId, ...create },
      update,
    });
  }
}
