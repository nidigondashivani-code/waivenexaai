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
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { Roles } from '#common/controllers/decorators/roles.decorator.js';
import { ErrorResponseDto, SuccessResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrganizationResponseDto } from '#modules/organization/organizations/models/dto/organization.dto.js';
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
} from '../models/dto/org-management.dto.js';
import {
  BrandingResponseDto,
  BusinessHoursResponseDto,
  HolidayListResponseDto,
  HolidayResponseDto,
  LocalizationResponseDto,
  SettingsResponseDto,
  WorkingDaysResponseDto,
} from '../models/dto/org-management-responses.dto.js';
import { OrganizationProfileService } from '../services/organization-profile.service.js';
import { BrandingService } from '../services/branding.service.js';
import { BusinessHoursService } from '../services/business-hours.service.js';
import { HolidaysService } from '../services/holidays.service.js';
import { OrganizationSettingsService } from '../services/organization-settings.service.js';
import { MAX_BRANDING_ASSET_BYTES } from '../services/branding.service.js';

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
  ) {}

  // ── Profile ────────────────────────────────────────────────────────────
  @Patch()
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update organization profile (name, slug, size, industry, legal name, website, description)' })
  @ApiOkResponse({ type: OrganizationResponseDto })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'SLUG_TAKEN' })
  update(@OrgId() organizationId: string, @Body() dto: UpdateOrganizationDto, @Req() req: Request) {
    return this.profile.update(organizationId, req.membership!.role, dto);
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
  updateLocalization(@OrgId() organizationId: string, @Body() dto: UpdateLocalizationDto) {
    return this.profile.updateLocalization(organizationId, dto);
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
  updateBranding(@OrgId() organizationId: string, @Body() dto: UpdateBrandingDto) {
    return this.branding.update(organizationId, dto);
  }

  @Post('branding/logo')
  @Permissions('org:update')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_BRANDING_ASSET_BYTES, files: 1 } }))
  @ApiConsumes('multipart/form-data')
  @ApiBody({ schema: { type: 'object', properties: { file: { type: 'string', format: 'binary' } }, required: ['file'] } })
  @ApiOperation({ summary: 'Upload the logo (?variant=logo|logoDark|favicon). PNG, JPEG, WebP, GIF, SVG or ICO up to 512 KB.' })
  @ApiOkResponse({ type: BrandingResponseDto })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'FILE_TOO_LARGE / UNSUPPORTED_FILE_TYPE / UNSAFE_SVG' })
  uploadLogo(@OrgId() organizationId: string, @Query() q: BrandingAssetQueryDto, @UploadedFile() file?: { buffer: Buffer; mimetype?: string }) {
    if (!file) throw new BadRequestException({ message: 'Attach an image in the "file" field', code: 'FILE_REQUIRED' });
    return this.branding.setAsset(organizationId, q.variant ?? 'logo', file);
  }

  @Delete('branding/logo')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Remove the logo (?variant=logo|logoDark|favicon)' })
  @ApiOkResponse({ type: BrandingResponseDto })
  removeLogo(@OrgId() organizationId: string, @Query() q: BrandingAssetQueryDto) {
    return this.branding.setAsset(organizationId, q.variant ?? 'logo', null);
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
  replaceBusinessHours(@OrgId() organizationId: string, @Body() dto: UpdateBusinessHoursDto) {
    return this.hours.replace(organizationId, dto.days);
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
  setWorkingDays(@OrgId() organizationId: string, @Body() dto: UpdateWorkingDaysDto) {
    return this.hours.setWorkingDays(organizationId, dto.workingDays);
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
  createHoliday(@OrgId() organizationId: string, @Body() dto: CreateHolidayDto) {
    return this.holidays.create(organizationId, dto);
  }

  @Patch('holidays/:holidayId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Update a holiday' })
  @ApiOkResponse({ type: HolidayResponseDto })
  updateHoliday(
    @OrgId() organizationId: string,
    @Param('holidayId', new ParseUUIDPipe()) holidayId: string,
    @Body() dto: UpdateHolidayDto,
  ) {
    return this.holidays.update(organizationId, holidayId, dto);
  }

  @Delete('holidays/:holidayId')
  @Permissions('org:update')
  @ApiOperation({ summary: 'Delete a holiday' })
  @ApiOkResponse({ type: SuccessResponseDto })
  removeHoliday(@OrgId() organizationId: string, @Param('holidayId', new ParseUUIDPipe()) holidayId: string) {
    return this.holidays.remove(organizationId, holidayId);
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
  updateSettings(@OrgId() organizationId: string, @Body() dto: UpdateSettingsDto) {
    return this.settings.update(organizationId, dto);
  }
}
