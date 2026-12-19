import { BadRequestException, ConflictException, NotFoundException } from '#app/utils/http-exceptions.js';
import { isUniqueViolation } from '#app/prisma/prisma-errors.js';
import type { Role } from '#app/constants/rbac.js';
import { canonicalLanguageTag, canonicalTimeZone, listCountries } from '#app/utils/locale/reference-data.js';
import { toOrganizationView } from '#app/services/organizations/organizations.service.js';
import type { Organization } from '#app/prisma/generated/prisma/client.js';
import type { UpdateLocalizationDto, UpdateOrganizationDto } from '#app/dto/organization-management/org-management.dto.js';
import { OrganizationProfileRepository } from '#app/repositories/organization-management/organization-profile.repository.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';
import { profileAudit } from '#app/utils/organization-management/audit-projections.js';

export interface LocalizationView {
  country: string | null;
  countryName: string | null;
  timezone: string;
  currency: string;
  defaultLanguage: string;
  languages: string[];
}

export class OrganizationProfileService {
  constructor(
    private readonly organizations: OrganizationProfileRepository,
    private readonly changes: OrganizationChangeRecorder,
  ) {}

  async load(organizationId: string): Promise<Organization> {
    const org = await this.organizations.findById(organizationId);
    if (!org) throw new NotFoundException({ message: 'Organization not found', code: 'ORGANIZATION_NOT_FOUND' });
    return org;
  }

  async update(organizationId: string, role: Role, dto: UpdateOrganizationDto) {
    const current = await this.load(organizationId);
    if (dto.slug && dto.slug !== current.slug) {
      const taken = await this.organizations.findBySlug(dto.slug);
      if (taken) throw slugTaken(dto.slug);
    }
    let after: ReturnType<typeof toOrganizationView>;
    try {
      const org = await this.organizations.update(organizationId, {
        name: dto.name,
        slug: dto.slug,
        size: dto.size,
        industry: dto.industry,
        legalName: dto.legalName,
        website: dto.website,
        description: dto.description,
      });
      after = toOrganizationView(org, role);
    } catch (err) {
      if (isUniqueViolation(err)) throw slugTaken(dto.slug ?? current.slug);
      throw err;
    }
    await this.changes.updated(organizationId, 'profile', 'Organization', profileAudit(current), profileAudit(after));
    return after;
  }

  /** Permanently deletes the organization (cascades to workspaces, memberships and settings). */
  async remove(organizationId: string, confirmSlug: string | undefined): Promise<{ success: true }> {
    const org = await this.load(organizationId);
    if (confirmSlug !== org.slug) {
      throw new BadRequestException({
        message: 'Pass ?confirm=<organization slug> to delete this organization',
        code: 'CONFIRMATION_MISMATCH',
      });
    }
    await this.organizations.delete(organizationId);
    return { success: true };
  }

  async getLocalization(organizationId: string): Promise<LocalizationView> {
    return localizationView(await this.load(organizationId));
  }

  async updateLocalization(organizationId: string, dto: UpdateLocalizationDto): Promise<LocalizationView> {
    const current = await this.load(organizationId);
    const before = localizationView(current);
    const languages = dto.languages
      ? [...new Set(dto.languages.map((l) => canonicalLanguageTag(l)!))]
      : current.languages;
    const defaultLanguage = dto.defaultLanguage ? canonicalLanguageTag(dto.defaultLanguage)! : current.defaultLanguage;
    if (!languages.includes(defaultLanguage)) {
      throw new BadRequestException({
        message: `defaultLanguage "${defaultLanguage}" must be one of the enabled languages`,
        code: 'DEFAULT_LANGUAGE_NOT_ENABLED',
        details: { defaultLanguage, languages },
      });
    }
    const org = await this.organizations.update(organizationId, {
      country: dto.country,
      timezone: dto.timezone ? canonicalTimeZone(dto.timezone) : undefined,
      currency: dto.currency,
      defaultLanguage,
      languages,
    });
    const after = localizationView(org);
    await this.changes.updated(organizationId, 'localization', 'Organization', before, after);
    return after;
  }
}

function localizationView(org: Organization): LocalizationView {
  return {
    country: org.country ?? null,
    countryName: org.country ? (listCountries().find((c) => c.code === org.country)?.name ?? null) : null,
    timezone: org.timezone,
    currency: org.currency,
    defaultLanguage: org.defaultLanguage,
    languages: org.languages,
  };
}

function slugTaken(slug: string) {
  return new ConflictException({ message: 'Organization slug is already taken', code: 'SLUG_TAKEN', details: { slug } });
}
