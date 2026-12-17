import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { UnitOfWork } from '#prisma/unit-of-work.js';
import { isUniqueViolation } from '#prisma/prisma-errors.js';
import { permissionsFor, type Role } from '#common/services/rbac/rbac.js';
import { MembershipRole } from '#prisma/generated/prisma/enums.js';
import type { Organization } from '#prisma/generated/prisma/client.js';
import { randomSuffix, slugify } from '#common/services/slug.js';
import { canonicalLanguageTag, canonicalTimeZone } from '#common/services/locale/reference-data.js';
import type { CreateOrganizationDto } from '../models/dto/organization.dto.js';
import { OrganizationsRepository } from '../models/repositories/organizations.repository.js';

/** Public organization shape (profile + localization + caller's role). */
export function toOrganizationView(org: Organization, role: Role) {
  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    size: org.size ?? null,
    industry: org.industry ?? null,
    legalName: org.legalName ?? null,
    website: org.website ?? null,
    description: org.description ?? null,
    country: org.country ?? null,
    timezone: org.timezone ?? 'UTC',
    currency: org.currency ?? 'USD',
    defaultLanguage: org.defaultLanguage ?? 'en',
    languages: org.languages ?? ['en'],
    role,
    permissions: permissionsFor(role),
    createdAt: org.createdAt,
    updatedAt: org.updatedAt,
  };
}
const view = toOrganizationView;

@Injectable()
export class OrganizationsService {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly uow: UnitOfWork,
  ) {}

  /** Creates the organization and makes the caller its OWNER (atomically). */
  async create(userId: string, dto: CreateOrganizationDto) {
    const explicit = dto.slug !== undefined;
    let slug = dto.slug ?? slugify(dto.name);

    for (let attempt = 0; attempt < 5; attempt++) {
      const taken = await this.organizations.findBySlug(slug);
      if (!taken) {
        try {
          const org = await this.uow.run(async (tx) => {
            const created = await this.organizations.create(
              {
                name: dto.name,
                slug,
                size: dto.size,
                industry: dto.industry,
                country: dto.country,
                timezone: dto.timezone ? canonicalTimeZone(dto.timezone) : 'UTC',
                currency: dto.currency ?? 'USD',
                defaultLanguage: dto.defaultLanguage ? canonicalLanguageTag(dto.defaultLanguage)! : 'en',
                languages: [dto.defaultLanguage ? canonicalLanguageTag(dto.defaultLanguage)! : 'en'],
                createdById: userId,
              },
              tx,
            );
            await this.organizations.addMember(userId, created.id, MembershipRole.OWNER, tx);
            return created;
          });
          return view(org, MembershipRole.OWNER);
        } catch (err) {
          if (!isUniqueViolation(err)) throw err;
        }
      }
      if (explicit) break;
      slug = `${slugify(dto.name).slice(0, 40)}-${randomSuffix()}`;
    }
    throw new ConflictException({ message: 'Organization slug is already taken', code: 'SLUG_TAKEN', details: { slug } });
  }

  async listForUser(userId: string) {
    const memberships = await this.organizations.activeMembershipsWithOrganization(userId);
    return { organizations: memberships.map((m) => view(m.organization, m.role)) };
  }

  async get(organizationId: string, role: Role) {
    const org = await this.organizations.findById(organizationId);
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });
    return view(org, role);
  }
}
