import { beforeEach, describe, expect, it } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { createFakePrisma, type FakePrisma } from '../../../support/fake-prisma.js';
import type { PrismaService } from '#app/prisma/prisma.service.js';
import { OrganizationProfileService } from '#app/services/organization-management/organization-profile.service.js';
import { BrandingService, DEFAULT_BRANDING } from '#app/services/organization-management/branding.service.js';
import { BusinessHoursService } from '#app/services/organization-management/business-hours.service.js';
import { HolidaysService } from '#app/services/organization-management/holidays.service.js';
import { OrganizationSettingsService } from '#app/services/organization-management/organization-settings.service.js';
import type { OrganizationChangeRecorder } from '#app/services/organization-management/organization-change-recorder.service.js';
import { OrganizationProfileRepository } from '#app/repositories/organization-management/organization-profile.repository.js';
import { BrandingRepository } from '#app/repositories/organization-management/branding.repository.js';
import { BusinessHoursRepository } from '#app/repositories/organization-management/business-hours.repository.js';
import { HolidaysRepository } from '#app/repositories/organization-management/holidays.repository.js';
import { OrganizationSettingsRepository } from '#app/repositories/organization-management/organization-settings.repository.js';
import {
  UpdateBrandingDto,
  UpdateBusinessHoursDto,
  UpdateLocalizationDto,
  UpdateOrganizationDto,
  UpdateSettingsDto,
} from '#app/dto/organization-management/org-management.dto.js';
import {
  canonicalLanguageTag,
  isCountryCode,
  isCurrencyCode,
  isTimeZone,
  listCountries,
  listCurrencies,
  listLanguages,
  listTimeZones,
} from '#app/utils/locale/reference-data.js';

/** Audit + events are covered by the e2e suite; unit tests only need the persistence behaviour. */
const changes = { updated: async () => {}, created: async () => {}, deleted: async () => {} } as unknown as OrganizationChangeRecorder;

async function errorsFor<T extends object>(cls: new () => T, body: object): Promise<string[]> {
  const errors = await validate(plainToInstance(cls, body), { whitelist: true, forbidNonWhitelisted: true });
  const flat = (es: typeof errors): string[] =>
    es.flatMap((e) => [...Object.values(e.constraints ?? {}), ...flat(e.children ?? [])]);
  return flat(errors);
}

describe('Organization management', () => {
  let db: FakePrisma;
  let prisma: PrismaService;
  let orgId: string;

  beforeEach(async () => {
    db = createFakePrisma();
    prisma = db as unknown as PrismaService;
    orgId = (await db.organization.create({ data: { name: 'Acme', slug: 'acme' } })).id;
  });

  describe('profile', () => {
    it('updates profile fields and returns the full view', async () => {
      const svc = new OrganizationProfileService(new OrganizationProfileRepository(prisma), changes);
      const res = await svc.update(orgId, 'ADMIN', {
        name: 'Acme Corp',
        legalName: 'Acme Corporation Pvt Ltd',
        website: 'https://acme.example',
        description: 'We make everything',
      });
      expect(res).toMatchObject({
        name: 'Acme Corp',
        slug: 'acme',
        legalName: 'Acme Corporation Pvt Ltd',
        timezone: 'UTC',
        currency: 'USD',
        languages: ['en'],
        role: 'ADMIN',
      });
    });

    it('rejects a slug taken by another organization', async () => {
      await db.organization.create({ data: { name: 'Other', slug: 'other' } });
      await expect(new OrganizationProfileService(new OrganizationProfileRepository(prisma), changes).update(orgId, 'OWNER', { slug: 'other' })).rejects.toMatchObject({
        status: 409,
        response: { code: 'SLUG_TAKEN' },
      });
    });

    it('deletes only with a matching ?confirm slug and cascades', async () => {
      const svc = new OrganizationProfileService(new OrganizationProfileRepository(prisma), changes);
      await db.holiday.create({ data: { organizationId: orgId, name: 'X', date: new Date('2026-01-01') } });
      await expect(svc.remove(orgId, 'wrong')).rejects.toMatchObject({ response: { code: 'CONFIRMATION_MISMATCH' } });
      await expect(svc.remove(orgId, 'acme')).resolves.toEqual({ success: true });
      expect(db.tables.organization).toHaveLength(0);
      expect(db.tables.holiday).toHaveLength(0);
    });

    it('validates profile DTO (null name rejected, null website clears)', async () => {
      expect(await errorsFor(UpdateOrganizationDto, { name: null })).not.toHaveLength(0);
      expect(await errorsFor(UpdateOrganizationDto, { website: null, industry: null })).toHaveLength(0);
      expect(await errorsFor(UpdateOrganizationDto, { website: 'not a url' })).not.toHaveLength(0);
    });
  });

  describe('localization', () => {
    it('updates country / timezone / currency / languages and canonicalises values', async () => {
      const svc = new OrganizationProfileService(new OrganizationProfileRepository(prisma), changes);
      const res = await svc.updateLocalization(orgId, {
        country: 'IN',
        timezone: 'Asia/Calcutta',
        currency: 'INR',
        languages: ['en', 'hi', 'hi'],
        defaultLanguage: 'hi',
      });
      expect(res).toEqual({
        country: 'IN',
        countryName: 'India',
        timezone: 'Asia/Kolkata',
        currency: 'INR',
        defaultLanguage: 'hi',
        languages: ['en', 'hi'],
      });
    });

    it('requires the default language to be enabled', async () => {
      await expect(
        new OrganizationProfileService(new OrganizationProfileRepository(prisma), changes).updateLocalization(orgId, { defaultLanguage: 'fr' }),
      ).rejects.toMatchObject({ response: { code: 'DEFAULT_LANGUAGE_NOT_ENABLED' } });
    });

    it('DTO rejects bad codes and upper-cases country/currency', async () => {
      expect(await errorsFor(UpdateLocalizationDto, { country: 'in', currency: 'inr', timezone: 'Europe/Paris' })).toHaveLength(0);
      const errs = await errorsFor(UpdateLocalizationDto, {
        country: 'XX',
        timezone: 'Mars/Olympus',
        currency: 'ABC',
        languages: ['zz-invalid-'],
      });
      expect(errs.join(' ')).toMatch(/country code/);
      expect(errs.join(' ')).toMatch(/time zone/);
      expect(errs.join(' ')).toMatch(/currency/);
      expect(errs.join(' ')).toMatch(/BCP 47/);
      expect(await errorsFor(UpdateLocalizationDto, { languages: [] })).not.toHaveLength(0);
    });
  });

  describe('branding', () => {
    it('returns defaults until customised, then patches partially', async () => {
      const svc = new BrandingService(new BrandingRepository(prisma), changes);
      expect(await svc.get(orgId)).toMatchObject({ ...DEFAULT_BRANDING, updatedAt: null });

      const first = await svc.update(orgId, { primaryColor: '#112233', logoUrl: 'https://cdn.example/logo.png' });
      expect(first).toMatchObject({ primaryColor: '#112233', secondaryColor: '#0EA5E9', logoUrl: 'https://cdn.example/logo.png' });

      const second = await svc.update(orgId, { logoUrl: null, accentColor: '#000000' });
      expect(second).toMatchObject({ primaryColor: '#112233', accentColor: '#000000', logoUrl: null });
      expect(db.tables.organizationBranding).toHaveLength(1);
    });

    it('DTO validates hex colours and URLs', async () => {
      expect(await errorsFor(UpdateBrandingDto, { primaryColor: 'red' })).not.toHaveLength(0);
      expect(await errorsFor(UpdateBrandingDto, { primaryColor: '#abcdef', faviconUrl: 'ftp://x' })).not.toHaveLength(0);
      expect(await errorsFor(UpdateBrandingDto, { primaryColor: '#ABCDEF', faviconUrl: null })).toHaveLength(0);
    });
  });

  describe('business hours & working days', () => {
    const week = (overrides: Record<number, object> = {}) =>
      Array.from({ length: 7 }, (_, d) => ({
        dayOfWeek: d,
        isWorkingDay: d >= 1 && d <= 5,
        opensAt: d >= 1 && d <= 5 ? '09:00' : null,
        closesAt: d >= 1 && d <= 5 ? '18:00' : null,
        ...overrides[d],
      }));

    it('defaults to Mon–Fri 09:00–17:00 in the org time zone', async () => {
      const res = await new BusinessHoursService(new BusinessHoursRepository(prisma), changes).get(orgId);
      expect(res.timezone).toBe('UTC');
      expect(res.days).toHaveLength(7);
      expect(res.days[0]).toEqual({ dayOfWeek: 0, dayName: 'Sunday', isWorkingDay: false, opensAt: null, closesAt: null });
      expect(res.days[1]).toMatchObject({ dayName: 'Monday', isWorkingDay: true, opensAt: '09:00', closesAt: '17:00' });
    });

    it('replaces the weekly schedule', async () => {
      const svc = new BusinessHoursService(new BusinessHoursRepository(prisma), changes);
      const res = await svc.replace(orgId, week({ 6: { isWorkingDay: true, opensAt: '10:00', closesAt: '14:00' } }));
      expect(res.days[6]).toMatchObject({ isWorkingDay: true, opensAt: '10:00', closesAt: '14:00' });
      expect(res.days[1].closesAt).toBe('18:00');
      expect(db.tables.organizationBusinessHour).toHaveLength(7);
      expect(await svc.getWorkingDays(orgId)).toEqual({ workingDays: [1, 2, 3, 4, 5, 6] });
    });

    it('rejects closing before opening and duplicate days', async () => {
      const svc = new BusinessHoursService(new BusinessHoursRepository(prisma), changes);
      await expect(svc.replace(orgId, week({ 2: { opensAt: '18:00', closesAt: '09:00' } }))).rejects.toMatchObject({
        response: { code: 'BUSINESS_HOURS_INVALID', details: { days: [2] } },
      });
      const dup = week();
      dup[6] = { ...dup[6], dayOfWeek: 5 };
      await expect(svc.replace(orgId, dup)).rejects.toMatchObject({ response: { code: 'BUSINESS_HOURS_INCOMPLETE' } });
    });

    it('DTO requires 7 entries and HH:mm times on working days', async () => {
      expect(await errorsFor(UpdateBusinessHoursDto, { days: week().slice(0, 5) })).not.toHaveLength(0);
      expect(await errorsFor(UpdateBusinessHoursDto, { days: week({ 1: { opensAt: '9am' } }) })).not.toHaveLength(0);
      expect(await errorsFor(UpdateBusinessHoursDto, { days: week({ 1: { opensAt: null } }) })).not.toHaveLength(0);
      expect(await errorsFor(UpdateBusinessHoursDto, { days: week() })).toHaveLength(0);
    });

    it('setting working days keeps existing hours and defaults new days', async () => {
      const svc = new BusinessHoursService(new BusinessHoursRepository(prisma), changes);
      await svc.replace(orgId, week());
      await svc.setWorkingDays(orgId, [1, 2, 3, 4, 6]);
      const { days } = await svc.get(orgId);
      expect(days[5]).toMatchObject({ isWorkingDay: false, opensAt: null });
      expect(days[1]).toMatchObject({ isWorkingDay: true, closesAt: '18:00' });
      expect(days[6]).toMatchObject({ isWorkingDay: true, opensAt: '09:00', closesAt: '17:00' });
    });
  });

  describe('holidays', () => {
    it('creates, lists by year with recurring projection, updates and deletes', async () => {
      const svc = new HolidaysService(new HolidaysRepository(prisma), changes);
      const ny = await svc.create(orgId, { name: 'New Year', date: '2025-01-01', recurring: true });
      await svc.create(orgId, { name: 'Diwali', date: '2026-11-08' });
      await svc.create(orgId, { name: 'Founders Day', date: '2027-03-01' });

      const y2026 = await svc.list(orgId, 2026);
      expect(y2026.holidays.map((h) => [h.name, h.occursOn])).toEqual([
        ['New Year', '2026-01-01'],
        ['Diwali', '2026-11-08'],
      ]);
      expect((await svc.list(orgId)).holidays).toHaveLength(3);
      // Recurring holidays do not appear before the year they start.
      expect((await svc.list(orgId, 2024)).holidays).toHaveLength(0);

      const updated = await svc.update(orgId, ny.id, { name: "New Year's Day", description: 'Office closed' });
      expect(updated).toMatchObject({ name: "New Year's Day", date: '2025-01-01', description: 'Office closed' });

      await svc.remove(orgId, ny.id);
      expect((await svc.list(orgId)).holidays).toHaveLength(2);
    });

    it('rejects duplicates, impossible dates and holidays of other organizations', async () => {
      const svc = new HolidaysService(new HolidaysRepository(prisma), changes);
      await svc.create(orgId, { name: 'Diwali', date: '2026-11-08' });
      await expect(svc.create(orgId, { name: 'Diwali', date: '2026-11-08' })).rejects.toMatchObject({
        status: 409,
        response: { code: 'HOLIDAY_EXISTS' },
      });
      await expect(svc.create(orgId, { name: 'Bad', date: '2026-02-30' })).rejects.toMatchObject({
        response: { code: 'INVALID_DATE' },
      });

      const other = await db.organization.create({ data: { name: 'Other', slug: 'other' } });
      const foreign = await svc.create(other.id, { name: 'Theirs', date: '2026-05-01' });
      await expect(svc.remove(orgId, foreign.id)).rejects.toMatchObject({ status: 404 });
    });

    it('projects Feb 29 recurring holidays onto Feb 28 in non-leap years', async () => {
      const svc = new HolidaysService(new HolidaysRepository(prisma), changes);
      await svc.create(orgId, { name: 'Leap', date: '2024-02-29', recurring: true });
      expect((await svc.list(orgId, 2025)).holidays[0].occursOn).toBe('2025-02-28');
      expect((await svc.list(orgId, 2028)).holidays[0].occursOn).toBe('2028-02-29');
    });
  });

  describe('settings', () => {
    it('returns defaults then patches', async () => {
      const svc = new OrganizationSettingsService(new OrganizationSettingsRepository(prisma), changes);
      expect(await svc.get(orgId)).toMatchObject({ dateFormat: 'YYYY-MM-DD', timeFormat: '24h', weekStartsOn: 1 });
      const res = await svc.update(orgId, { timeFormat: '12h', allowedEmailDomains: ['acme.com'] });
      expect(res).toMatchObject({ timeFormat: '12h', dateFormat: 'YYYY-MM-DD', allowedEmailDomains: ['acme.com'] });
    });

    it('DTO validates enums, ranges and domains (lower-cased)', async () => {
      expect(await errorsFor(UpdateSettingsDto, { timeFormat: '13h' })).not.toHaveLength(0);
      expect(await errorsFor(UpdateSettingsDto, { weekStartsOn: 7 })).not.toHaveLength(0);
      expect(await errorsFor(UpdateSettingsDto, { fiscalYearStartMonth: 0 })).not.toHaveLength(0);
      expect(await errorsFor(UpdateSettingsDto, { allowedEmailDomains: ['not a domain'] })).not.toHaveLength(0);
      const dto = plainToInstance(UpdateSettingsDto, { allowedEmailDomains: [' ACME.com '] });
      expect(dto.allowedEmailDomains).toEqual(['acme.com']);
    });
  });

  describe('reference data', () => {
    it('lists countries, time zones, currencies and languages', () => {
      const countries = listCountries();
      expect(countries.length).toBeGreaterThan(200);
      expect(countries).toContainEqual({ code: 'IN', name: 'India' });
      expect(countries.some((c) => ['ZZ', 'EU', 'XA'].includes(c.code))).toBe(false);

      const zones = listTimeZones();
      expect(zones.find((z) => z.code === 'Asia/Kolkata')).toMatchObject({ offset: '+05:30' });
      expect(zones.some((z) => z.code === 'UTC')).toBe(true);

      expect(listCurrencies().find((c) => c.code === 'INR')).toMatchObject({ name: 'Indian Rupee', symbol: '₹' });
      const langs = listLanguages();
      expect(langs.find((l) => l.code === 'hi')).toMatchObject({ name: 'Hindi', rtl: false });
      expect(langs.find((l) => l.code === 'ar')?.rtl).toBe(true);
    });

    it('validators', () => {
      expect(isCountryCode('US')).toBe(true);
      expect(isCountryCode('us')).toBe(false);
      expect(isTimeZone('America/New_York')).toBe(true);
      expect(isTimeZone('Nowhere/City')).toBe(false);
      expect(isCurrencyCode('EUR')).toBe(true);
      expect(isCurrencyCode('EURO')).toBe(false);
      expect(canonicalLanguageTag('PT-br')).toBe('pt-BR');
      expect(canonicalLanguageTag('xx')).toBeNull();
    });
  });
});
