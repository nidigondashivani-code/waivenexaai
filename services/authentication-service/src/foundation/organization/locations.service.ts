import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '../../common/events/domain-events.service.js';
import { ilike, paginated, pageArgs } from '../../common/http/pagination.js';
import { canonicalTimeZone } from '../../common/locale/reference-data.js';
import { PrismaService } from '../../prisma/prisma.service.js';
import { isUniqueViolation } from '../../prisma/prisma-errors.js';
import type { OrganizationLocation, Prisma } from '../../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import type { CreateLocationDto, ListLocationsQueryDto, UpdateLocationDto } from './dto/location.dto.js';

const MODULE = 'organization';

export const toLocationView = (l: OrganizationLocation) => ({
  id: l.id,
  name: l.name,
  addressLine1: l.addressLine1,
  addressLine2: l.addressLine2 ?? null,
  city: l.city,
  region: l.region ?? null,
  postalCode: l.postalCode ?? null,
  country: l.country,
  timezone: l.timezone ?? null,
  phone: l.phone ?? null,
  isPrimary: l.isPrimary,
  createdAt: l.createdAt,
  updatedAt: l.updatedAt,
});
export type LocationView = ReturnType<typeof toLocationView>;

/** Organization offices / sites. At most one is primary; names are unique per organization. */
@Injectable()
export class LocationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListLocationsQueryDto) {
    const where: Prisma.OrganizationLocationWhereInput = {
      organizationId,
      ...(q.search ? { OR: [{ name: ilike(q.search) }, { city: ilike(q.search) }, { addressLine1: ilike(q.search) }, { region: ilike(q.search) }] } : {}),
    };
    const field = q.sort ?? 'name';
    const order = q.sort ? q.order : 'asc';
    const [rows, total] = await Promise.all([
      this.prisma.organizationLocation.findMany({ where, orderBy: [{ isPrimary: 'desc' }, { [field]: order }], ...pageArgs(q) }),
      this.prisma.organizationLocation.count({ where }),
    ]);
    return paginated(rows.map(toLocationView), total, q);
  }

  async get(organizationId: string, id: string): Promise<LocationView> {
    return toLocationView(await this.require(organizationId, id));
  }

  async create(organizationId: string, dto: CreateLocationDto): Promise<LocationView> {
    // The first location is primary automatically.
    const isPrimary = dto.isPrimary ?? (await this.prisma.organizationLocation.count({ where: { organizationId } })) === 0;
    if (isPrimary) await this.clearPrimary(organizationId);
    let row: OrganizationLocation;
    try {
      row = await this.prisma.organizationLocation.create({
        data: {
          organizationId,
          name: dto.name,
          addressLine1: dto.addressLine1,
          addressLine2: dto.addressLine2 ?? null,
          city: dto.city,
          region: dto.region ?? null,
          postalCode: dto.postalCode ?? null,
          country: dto.country,
          timezone: dto.timezone ? canonicalTimeZone(dto.timezone) : null,
          phone: dto.phone ?? null,
          isPrimary,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name);
      throw err;
    }
    const view = toLocationView(row);
    await this.audit.created(MODULE, 'OrganizationLocation', view, organizationId);
    this.events.publish('organization.location_created', organizationId, { id: view.id, name: view.name }, { target: { type: 'location', id: view.id } });
    return view;
  }

  async update(organizationId: string, id: string, dto: UpdateLocationDto): Promise<LocationView> {
    const before = toLocationView(await this.require(organizationId, id));
    if (dto.isPrimary === true && !before.isPrimary) await this.clearPrimary(organizationId);
    let row: OrganizationLocation;
    try {
      row = await this.prisma.organizationLocation.update({
        where: { id },
        data: {
          name: dto.name,
          addressLine1: dto.addressLine1,
          addressLine2: dto.addressLine2,
          city: dto.city,
          region: dto.region,
          postalCode: dto.postalCode,
          country: dto.country,
          timezone: dto.timezone === undefined ? undefined : dto.timezone === null ? null : canonicalTimeZone(dto.timezone),
          phone: dto.phone,
          isPrimary: dto.isPrimary,
        },
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw nameTaken(dto.name ?? before.name);
      throw err;
    }
    const after = toLocationView(row);
    await this.audit.updated(MODULE, 'OrganizationLocation', before, after, organizationId);
    this.events.publish('organization.location_updated', organizationId, { id, name: after.name }, { target: { type: 'location', id } });
    return after;
  }

  async remove(organizationId: string, id: string): Promise<{ success: true }> {
    const before = toLocationView(await this.require(organizationId, id));
    await this.prisma.organizationLocation.delete({ where: { id } });
    if (before.isPrimary) {
      // Promote the oldest remaining location so there is always a primary when any exist.
      const next = await this.prisma.organizationLocation.findFirst({ where: { organizationId }, orderBy: { createdAt: 'asc' } });
      if (next) await this.prisma.organizationLocation.update({ where: { id: next.id }, data: { isPrimary: true } });
    }
    await this.audit.deleted(MODULE, 'OrganizationLocation', before, organizationId);
    this.events.publish('organization.location_deleted', organizationId, { id, name: before.name }, { target: { type: 'location', id } });
    return { success: true };
  }

  private clearPrimary(organizationId: string) {
    return this.prisma.organizationLocation.updateMany({ where: { organizationId, isPrimary: true }, data: { isPrimary: false } });
  }

  private async require(organizationId: string, id: string): Promise<OrganizationLocation> {
    const row = await this.prisma.organizationLocation.findFirst({ where: { id, organizationId } });
    if (!row) throw new NotFoundException({ message: 'Location not found', code: 'LOCATION_NOT_FOUND' });
    return row;
  }
}

function nameTaken(name: string) {
  return new ConflictException({ message: `A location named "${name}" already exists`, code: 'LOCATION_EXISTS', details: { field: 'name' } });
}
