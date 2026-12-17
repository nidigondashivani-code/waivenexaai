import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { canonicalTimeZone } from '#common/services/locale/reference-data.js';
import { isUniqueViolation } from '#prisma/prisma-errors.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import { LocationsRepository, type OrganizationLocation } from '../models/repositories/locations.repository.js';
import type { CreateLocationDto, ListLocationsQueryDto, UpdateLocationDto } from '../models/dto/location.dto.js';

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
    private readonly repo: LocationsRepository,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListLocationsQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    return paginated(rows.map(toLocationView), total, q);
  }

  async get(organizationId: string, id: string): Promise<LocationView> {
    return toLocationView(await this.require(organizationId, id));
  }

  async create(organizationId: string, dto: CreateLocationDto): Promise<LocationView> {
    // The first location is primary automatically.
    const isPrimary = dto.isPrimary ?? (await this.repo.count(organizationId)) === 0;
    if (isPrimary) await this.clearPrimary(organizationId);
    let row: OrganizationLocation;
    try {
      row = await this.repo.create({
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
      row = await this.repo.update(id, {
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
    await this.repo.delete(id);
    if (before.isPrimary) {
      // Promote the oldest remaining location so there is always a primary when any exist.
      const next = await this.repo.findOldest(organizationId);
      if (next) await this.repo.update(next.id, { isPrimary: true });
    }
    await this.audit.deleted(MODULE, 'OrganizationLocation', before, organizationId);
    this.events.publish('organization.location_deleted', organizationId, { id, name: before.name }, { target: { type: 'location', id } });
    return { success: true };
  }

  private clearPrimary(organizationId: string) {
    return this.repo.clearPrimary(organizationId);
  }

  private async require(organizationId: string, id: string): Promise<OrganizationLocation> {
    const row = await this.repo.findById(organizationId, id);
    if (!row) throw new NotFoundException({ message: 'Location not found', code: 'LOCATION_NOT_FOUND' });
    return row;
  }
}

function nameTaken(name: string) {
  return new ConflictException({ message: `A location named "${name}" already exists`, code: 'LOCATION_EXISTS', details: { field: 'name' } });
}
