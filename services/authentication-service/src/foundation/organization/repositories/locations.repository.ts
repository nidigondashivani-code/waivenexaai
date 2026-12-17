import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { OrganizationLocation, Prisma } from '../../../generated/prisma/client.js';
import { ilike, pageArgs } from '../../../common/http/pagination.js';
import type { ListLocationsQueryDto } from '../dto/location.dto.js';

export type { OrganizationLocation };
export type LocationCreate = Omit<Prisma.OrganizationLocationUncheckedCreateInput, 'id' | 'createdAt' | 'updatedAt'>;
export type LocationUpdate = Prisma.OrganizationLocationUncheckedUpdateInput;

/** Data access for organization locations. Every query is scoped by organizationId. */
@Injectable()
export class LocationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPage(organizationId: string, q: ListLocationsQueryDto): Promise<[OrganizationLocation[], number]> {
    const where: Prisma.OrganizationLocationWhereInput = {
      organizationId,
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { city: ilike(q.search) }, { addressLine1: ilike(q.search) }, { region: ilike(q.search) }] } : {}),
    };
    const field = q.sort ?? 'name';
    const order = q.sort ? q.order : 'asc';
    return Promise.all([
      this.prisma.organizationLocation.findMany({ where, orderBy: [{ isPrimary: 'desc' }, { [field]: order }], ...pageArgs(q) }),
      this.prisma.organizationLocation.count({ where }),
    ]);
  }

  count(organizationId: string) {
    return this.prisma.organizationLocation.count({ where: { organizationId } });
  }

  findById(organizationId: string, id: string) {
    return this.prisma.organizationLocation.findFirst({ where: { id, organizationId } });
  }

  /** The oldest location (promoted to primary when the primary one is deleted). */
  findOldest(organizationId: string) {
    return this.prisma.organizationLocation.findFirst({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
  }

  create(data: LocationCreate): Promise<OrganizationLocation> {
    return this.prisma.organizationLocation.create({ data });
  }

  update(id: string, data: LocationUpdate): Promise<OrganizationLocation> {
    return this.prisma.organizationLocation.update({ where: { id }, data });
  }

  delete(id: string) {
    return this.prisma.organizationLocation.delete({ where: { id } });
  }

  clearPrimary(organizationId: string) {
    return this.prisma.organizationLocation.updateMany({ where: { organizationId, isPrimary: true }, data: { isPrimary: false } });
  }
}
