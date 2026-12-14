import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Patch, Post, Put, Query, Req, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';
import { createHash } from 'node:crypto';
import { Permissions } from '../common/decorators/permissions.decorator.js';
import { Roles } from '../common/decorators/roles.decorator.js';
import { ErrorResponseDto, SuccessResponseDto } from '../auth/dto/auth-responses.dto.js';
import { OrganizationResponseDto } from '../organizations/dto/organization.dto.js';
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
} from './dto/org-management.dto.js';
import {
  BrandingResponseDto,
  BusinessHoursResponseDto,
  HolidayListResponseDto,
  HolidayResponseDto,
  LocalizationResponseDto,
  SettingsResponseDto,
  WorkingDaysResponseDto,
} from './dto/org-management-responses.dto.js';
import { OrganizationProfileService } from './organization-profile.service.js';
import { BrandingService } from './branding.service.js';
import { BusinessHoursService } from './business-hours.service.js';
import { HolidaysService } from './holidays.service.js';
import { OrganizationSettingsService } from './organization-settings.service.js';
import { OrganizationChangeRecorder } from './organization-change-recorder.service.js';
import { MAX_BRANDING_ASSET_BYTES } from './branding.service.js';

const OrgId = () => Param('organizationId', new ParseUUIDPipe());

/**
 * Organization management. Reads need `org:read` (any member); writes need `org:update`
 * (ADMIN or OWNER); deleting the organization needs OWNER (`org:delete`).
 */
@ApiTags('organization-management')
@ApiBearerAuth()
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId')
export class OrganizationManagementController {
  constructor(
    private readonly profile: OrganizationProfileService,
    private readonly branding: BrandingService,
    private readonly hours: BusinessHoursService,
    private readonly holidays: HolidaysService,
    private readonly settings: OrganizationSettingsService,
    private readonly changes: OrganizationChangeRecorder,
  ) {}

  // ── Profile ────────────────────────────────────────────────────────────
  @Patch()
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update organization profile (name, slug, size, industry, legal name, website, description)' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'SLUG_TAKEN' })
  async update(@OrgId() organizationId: string, @Body() dto: UpdateOrganizationDto, @Req() req: Request) {
    const before = await this.profile.load(organizationId);
    const after = await this.profile.update(organizationId, req.membership!.role, dto);
    await this.changes.updated(organizationId, 'profile', 'Organization', profileAudit(before), profileAudit(after));
    return after;
  }

  @Delete()
  @Roles('OWNER')
  @Permissions('org:delete')
  @ApiOperation({ summary: 'Delete the organization (OWNER only). Requires ?confirm=<slug>.' })
  @ApiQuery({ name: 'confirm', required: true, description: 'The organization slug, as confirmation' })
  @ApiOkResponse({ type: SuccessResponseDto })
  remove(@OrgId() organizationId: string, @Query('confirm') confirm?: string) {
    return this.profile.remove(organizationId, confirm);
  }

  // ── Localization: country / timezone / currency / languages ───────────
  @Get('localization')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Country, time zone, currency and languages' })
  @ApiOkResponse({ type: LocalizationResponseDto })
  getLocalization(@OrgId() organizationId: string) {
    return this.profile.getLocalization(organizationId);
  }

  @Patch('localization')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update country, time zone, currency, default language and enabled languages' })
  @ApiOkResponse({ type: LocalizationResponseDto })
  async updateLocalization(@OrgId() organizationId: string, @Body() dto: UpdateLocalizationDto) {
    const before = await this.profile.getLocalization(organizationId);
    const after = await this.profile.updateLocalization(organizationId, dto);
    await this.changes.updated(organizationId, 'localization', 'Organization', before, after);
    return after;
  }

  // ── Branding ───────────────────────────────────────────────────────────
  @Get('branding')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Branding (defaults when never customised)' })
  @ApiOkResponse({ type: BrandingResponseDto })
  getBranding(@OrgId() organizationId: string) {
    return this.branding.get(organizationId);
  }

  @Patch('branding')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Partially update branding (send null to clear a URL/font/footer)' })
  @ApiOkResponse({ type: BrandingResponseDto })
  async updateBranding(@OrgId() organizationId: string, @Body() dto: UpdateBrandingDto) {
    const before = await this.branding.get(organizationId);
    const after = await this.branding.update(organizationId, dto);
    await this.changes.updated(organizationId, 'branding', 'OrganizationBranding', brandingAudit(before), brandingAudit(after));
    return after;
  }

  @Post('branding/logo')
  @Permissions('org:update')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BRANDING_ASSET_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @ApiOperation({ summary: 'Upload the logo (?variant=logo|logoDark|favicon). PNG, JPEG, WebP, GIF, SVG or ICO up to 512 KB.' })
  @ApiOkResponse({ type: BrandingResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'FILE_TOO_LARGE / UNSUPPORTED_FILE_TYPE / UNSAFE_SVG' })
  async uploadLogo(@OrgId() organizationId: string, @Query() q: BrandingAssetQueryDto, @UploadedFile() file?: { buffer: Buffer; mimetype?: string }) {
    if (!file) throw new BadRequestException({ message: 'Attach an image in the "file" field', code: 'FILE_REQUIRED' });
    const before = await this.branding.get(organizationId);
    const after = await this.branding.setAsset(organizationId, q.variant ?? 'logo', file);
    await this.changes.updated(organizationId, 'branding', 'OrganizationBranding', brandingAudit(before), brandingAudit(after));
    return after;
  }

  @Delete('branding/logo')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Remove the logo (?variant=logo|logoDark|favicon)' })
  @ApiOkResponse({ type: BrandingResponseDto })
  async removeLogo(@OrgId() organizationId: string, @Query() q: BrandingAssetQueryDto) {
    const before = await this.branding.get(organizationId);
    const after = await this.branding.setAsset(organizationId, q.variant ?? 'logo', null);
    await this.changes.updated(organizationId, 'branding', 'OrganizationBranding', brandingAudit(before), brandingAudit(after));
    return after;
  }

  // ── Business hours & working days ─────────────────────────────────────
  @Get('business-hours')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Weekly business hours (7 days, default Mon–Fri 09:00–17:00)' })
  @ApiOkResponse({ type: BusinessHoursResponseDto })
  getBusinessHours(@OrgId() organizationId: string) {
    return this.hours.get(organizationId);
  }

  @Put('business-hours')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Replace the weekly schedule (exactly 7 entries)' })
  @ApiOkResponse({ type: BusinessHoursResponseDto })
  async replaceBusinessHours(@OrgId() organizationId: string, @Body() dto: UpdateBusinessHoursDto) {
    const before = await this.hours.get(organizationId);
    const after = await this.hours.replace(organizationId, dto.days);
    await this.changes.updated(organizationId, 'business hours', 'OrganizationBusinessHours', { days: before.days }, { days: after.days });
    return after;
  }

  @Get('working-days')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Working days of the week (0 = Sunday)' })
  @ApiOkResponse({ type: WorkingDaysResponseDto })
  getWorkingDays(@OrgId() organizationId: string) {
    return this.hours.getWorkingDays(organizationId);
  }

  @Put('working-days')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Set working days (keeps existing hours; new days default to 09:00–17:00)' })
  @ApiOkResponse({ type: WorkingDaysResponseDto })
  async setWorkingDays(@OrgId() organizationId: string, @Body() dto: UpdateWorkingDaysDto) {
    const before = await this.hours.getWorkingDays(organizationId);
    const after = await this.hours.setWorkingDays(organizationId, dto.workingDays);
    await this.changes.updated(organizationId, 'working days', 'OrganizationBusinessHours', before, after);
    return after;
  }

  // ── Holiday calendar ──────────────────────────────────────────────────
  @Get('holidays')
  @Permissions('org:read')
  @ApiOperation({ summary: 'List holidays; ?year= returns holidays occurring that year (recurring ones projected)' })
  @ApiOkResponse({ type: HolidayListResponseDto })
  listHolidays(@OrgId() organizationId: string, @Query() query: ListHolidaysQueryDto) {
    return this.holidays.list(organizationId, query.year);
  }

  @Post('holidays')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Add a holiday' })
  @ApiCreatedResponse({ type: HolidayResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'HOLIDAY_EXISTS' })
  async createHoliday(@OrgId() organizationId: string, @Body() dto: CreateHolidayDto) {
    const created = await this.holidays.create(organizationId, dto);
    await this.changes.created(organizationId, 'holidays', 'Holiday', created);
    return created;
  }

  @Patch('holidays/:holidayId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update a holiday' })
  @ApiOkResponse({ type: HolidayResponseDto })
  async updateHoliday(
    @OrgId() organizationId: string,
    @Param('holidayId', new ParseUUIDPipe()) holidayId: string,
    @Body() dto: UpdateHolidayDto,
  ) {
    const before = (await this.holidays.list(organizationId)).holidays.find((h) => h.id === holidayId);
    const after = await this.holidays.update(organizationId, holidayId, dto);
    await this.changes.updated(organizationId, 'holidays', 'Holiday', before ?? {}, after);
    return after;
  }

  @Delete('holidays/:holidayId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Delete a holiday' })
  @ApiOkResponse({ type: SuccessResponseDto })
  async removeHoliday(@OrgId() organizationId: string, @Param('holidayId', new ParseUUIDPipe()) holidayId: string) {
    const before = (await this.holidays.list(organizationId)).holidays.find((h) => h.id === holidayId);
    const result = await this.holidays.remove(organizationId, holidayId);
    if (before) await this.changes.deleted(organizationId, 'holidays', 'Holiday', before);
    return result;
  }

  // ── Settings ───────────────────────────────────────────────────────────
  @Get('settings')
  @Permissions('org:read')
  @ApiOperation({ summary: 'Organization settings (defaults when never customised)' })
  @ApiOkResponse({ type: SettingsResponseDto })
  getSettings(@OrgId() organizationId: string) {
    return this.settings.get(organizationId);
  }

  @Patch('settings')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Partially update organization settings' })
  @ApiOkResponse({ type: SettingsResponseDto })
  async updateSettings(@OrgId() organizationId: string, @Body() dto: UpdateSettingsDto) {
    const before = await this.settings.get(organizationId);
    const after = await this.settings.update(organizationId, dto);
    await this.changes.updated(organizationId, 'settings', 'OrganizationSettings', omitTimestamps(before), omitTimestamps(after));
    return after;
  }
}

const omitTimestamps = <T extends { updatedAt?: unknown }>({ updatedAt: _u, ...rest }: T) => rest;

const profileAudit = (o: { name: string; slug: string; size?: unknown; industry?: unknown; legalName?: unknown; website?: unknown; description?: unknown }) => ({
  name: o.name,
  slug: o.slug,
  size: o.size ?? null,
  industry: o.industry ?? null,
  legalName: o.legalName ?? null,
  website: o.website ?? null,
  description: o.description ?? null,
});

/** Inline images are summarised (size + type) instead of copying base64 into the audit log. */
const brandingAudit = ({ updatedAt: _u, organizationId: _o, ...b }: { updatedAt: unknown; organizationId: string } & Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(b).map(([k, v]) =>
      typeof v === 'string' && v.startsWith('data:') ? [k, `${v.slice(5, v.indexOf(';'))} upload ${createHash('sha256').update(v).digest('hex').slice(0, 12)}`] : [k, v],
    ),
  );
