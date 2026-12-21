import { ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { UnitOfWork, type Transaction } from '#app/prisma/unit-of-work.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import { permissionsFor, type Role } from '#app/constants/rbac.js';
import { MembershipRole } from '#app/prisma/generated/prisma/enums.js';
import type { Organization } from '#app/prisma/generated/prisma/client.js';
import { randomSuffix, slugify } from '#app/utils/slug.js';
import { canonicalLanguageTag, canonicalTimeZone } from '#app/utils/locale/reference-data.js';
import type { CreateOrganizationDto } from '#app/dto/organizations/organization.dto.js';
import { OrganizationsRepository } from '#app/repositories/organizations/organizations.repository.js';

/** What a new organization needs besides its owner (implemented by CreditService). */
export interface OrganizationProvisioning {
  ensurePlans(): Promise<void>;
  provision(organizationId: string, tx: Transaction): Promise<void>;
}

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

export class OrganizationsService {
  constructor(
    private readonly organizations: OrganizationsRepository,
    private readonly uow: UnitOfWork,
    /** Gives the new organization its subscription and credit wallet, in the same transaction */
    private readonly provisioning?: OrganizationProvisioning,
  ) {}

  /** Creates the organization with its Free subscription and credit wallet, and makes the caller its OWNER (atomically). */
  async create(userId: string, dto: CreateOrganizationDto) {
    await this.provisioning?.ensurePlans();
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
            await this.provisioning?.provision(created.id, tx);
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

  /** 409 ORGANIZATION_TAKEN when an organization with this name (compared by its slug) exists. */
  async assertNameAvailable(name: string): Promise<void> {
    if (await this.organizations.findBySlug(slugify(name))) {
      throw new ConflictException({ message: 'An organization with this name already exists', code: 'ORGANIZATION_TAKEN' });
    }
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
