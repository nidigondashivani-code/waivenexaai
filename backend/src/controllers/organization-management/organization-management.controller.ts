import { BadRequestException } from '#app/utils/http-exceptions.js';
import { pathParam, validatedBody, queryValue, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import {
  BrandingAssetQueryDto,
  CreateHolidayDto,
  ListHolidaysQueryDto,
  UpdateBrandingDto,
  UpdateBusinessHoursDto,
  UpdateHolidayDto,
  UpdateLocalizationDto,
  UpdateOrganizationDto,
  UpdateSettingsDto,
  UpdateWorkingDaysDto,
} from '#app/dto/organization-management/org-management.dto.js';
import { OrganizationProfileService } from '#app/services/organization-management/organization-profile.service.js';
import { BrandingService } from '#app/services/organization-management/branding.service.js';
import { BusinessHoursService } from '#app/services/organization-management/business-hours.service.js';
import { HolidaysService } from '#app/services/organization-management/holidays.service.js';
import { OrganizationSettingsService } from '#app/services/organization-management/organization-settings.service.js';

/**
 * Organization management. Reads need `org:read` (any member); writes need `org:update`
 * (ADMIN or OWNER); deleting the organization needs OWNER (`org:delete`).
 */
export class OrganizationManagementController {
  constructor(
    private readonly profile: OrganizationProfileService,
    private readonly branding: BrandingService,
    private readonly hours: BusinessHoursService,
    private readonly holidays: HolidaysService,
    private readonly settings: OrganizationSettingsService,
  ) {}

  // ── Profile ────────────────────────────────────────────────────────────
  /** Update organization profile (name, slug, size, industry, legal name, website, description) */
  update = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateOrganizationDto>(req);
    return reply(res, 200, await this.profile.update(organizationId, req.membership!.role, dto));
  };

  /** Delete the organization (OWNER only). Requires ?confirm=<slug>. */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const confirm = queryValue(req, 'confirm');
    return reply(res, 200, await this.profile.remove(organizationId, confirm));
  };

  // ── Localization: country / timezone / currency / languages ───────────
  /** Country, time zone, currency and languages */
  getLocalization = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.profile.getLocalization(organizationId));
  };

  /** Update country, time zone, currency, default language and enabled languages */
  updateLocalization = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateLocalizationDto>(req);
    return reply(res, 200, await this.profile.updateLocalization(organizationId, dto));
  };

  // ── Branding ───────────────────────────────────────────────────────────
  /** Branding (defaults when never customised) */
  getBranding = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.branding.get(organizationId));
  };

  /** Partially update branding (send null to clear a URL/font/footer) */
  updateBranding = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateBrandingDto>(req);
    return reply(res, 200, await this.branding.update(organizationId, dto));
  };

  /** Upload the logo (?variant=logo|logoDark|favicon). PNG, JPEG, WebP, GIF, SVG or ICO up to 512 KB. */
  uploadLogo = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<BrandingAssetQueryDto>(req);
    const file = req.file as { buffer: Buffer; mimetype?: string } | undefined;
    if (!file) throw new BadRequestException({ message: 'Attach an image in the "file" field', code: 'FILE_REQUIRED' });
    return reply(res, 201, await this.branding.setAsset(organizationId, q.variant ?? 'logo', file));
  };

  /** Remove the logo (?variant=logo|logoDark|favicon) */
  removeLogo = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<BrandingAssetQueryDto>(req);
    return reply(res, 200, await this.branding.setAsset(organizationId, q.variant ?? 'logo', null));
  };

  // ── Business hours & working days ─────────────────────────────────────
  /** Weekly business hours (7 days, default Mon–Fri 09:00–17:00) */
  getBusinessHours = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.hours.get(organizationId));
  };

  /** Replace the weekly schedule (exactly 7 entries) */
  replaceBusinessHours = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateBusinessHoursDto>(req);
    return reply(res, 200, await this.hours.replace(organizationId, dto.days));
  };

  /** Working days of the week (0 = Sunday) */
  getWorkingDays = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.hours.getWorkingDays(organizationId));
  };

  /** Set working days (keeps existing hours; new days default to 09:00–17:00) */
  setWorkingDays = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateWorkingDaysDto>(req);
    return reply(res, 200, await this.hours.setWorkingDays(organizationId, dto.workingDays));
  };

  // ── Holiday calendar ──────────────────────────────────────────────────
  /** List holidays; ?year= returns holidays occurring that year (recurring ones projected) */
  listHolidays = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListHolidaysQueryDto>(req);
    return reply(res, 200, await this.holidays.list(organizationId, query.year));
  };

  /** Add a holiday */
  createHoliday = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreateHolidayDto>(req);
    return reply(res, 201, await this.holidays.create(organizationId, dto));
  };

  /** Update a holiday */
  updateHoliday = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const holidayId = pathParam(req, 'holidayId');
    const dto = validatedBody<UpdateHolidayDto>(req);
    return reply(res, 200, await this.holidays.update(organizationId, holidayId, dto));
  };

  /** Delete a holiday */
  removeHoliday = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const holidayId = pathParam(req, 'holidayId');
    return reply(res, 200, await this.holidays.remove(organizationId, holidayId));
  };

  // ── Settings ───────────────────────────────────────────────────────────
  /** Organization settings (defaults when never customised) */
  getSettings = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.settings.get(organizationId));
  };

  /** Partially update organization settings */
  updateSettings = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateSettingsDto>(req);
    return reply(res, 200, await this.settings.update(organizationId, dto));
  };
}
