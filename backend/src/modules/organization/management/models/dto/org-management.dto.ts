import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsFQDN,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { OrganizationSize } from '#prisma/generated/prisma/enums.js';
import { Trim } from '#common/controllers/http/transforms.js';
import { SLUG_PATTERN } from '#common/services/slug.js';
import {
  HEX_COLOR,
  ISO_DATE,
  IsCountryCode,
  IsCurrencyCode,
  IsLanguageTag,
  IsTimeZone,
  TIME_OF_DAY,
} from '#common/services/locale/locale.validators.js';

/** Field may be omitted, but if present must be valid (null is rejected). */
const Optional = () => ValidateIf((_o, v) => v !== undefined);
/** Field may be omitted or set to null (to clear it). */
const Nullable = () => IsOptional();
const Upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const HTTPS_URL = { protocols: ['https', 'http'], require_protocol: true, require_tld: false };

export const DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'DD.MM.YYYY', 'DD-MM-YYYY', 'D MMM YYYY'] as const;
export const TIME_FORMATS = ['12h', '24h'] as const;

// ── Profile ──────────────────────────────────────────────────────────────
export class UpdateOrganizationDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 100 })
  @Optional() @Trim() @IsString() @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({ description: 'Globally unique; 3-48 lowercase letters, digits, hyphens' })
  @Optional() @Trim() @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @ApiPropertyOptional({ enum: OrganizationSize, nullable: true })
  @Nullable() @IsEnum(OrganizationSize)
  size?: OrganizationSize | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 100 })
  @Nullable() @Trim() @IsString() @Length(1, 100)
  industry?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 200 })
  @Nullable() @Trim() @IsString() @Length(1, 200)
  legalName?: string | null;

  @ApiPropertyOptional({ nullable: true, example: 'https://acme.com' })
  @Nullable() @Trim() @IsUrl(HTTPS_URL) @MaxLength(2048)
  website?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 })
  @Nullable() @Trim() @IsString() @MaxLength(1000)
  description?: string | null;
}

// ── Localization (country / timezone / currency / languages) ─────────────
export class UpdateLocalizationDto {
  @ApiPropertyOptional({ example: 'IN', nullable: true, description: 'ISO 3166-1 alpha-2' })
  @Nullable() @Upper() @IsCountryCode()
  country?: string | null;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', description: 'IANA time zone' })
  @Optional() @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ example: 'INR', description: 'ISO 4217' })
  @Optional() @Upper() @IsCurrencyCode()
  currency?: string;

  @ApiPropertyOptional({ example: 'en', description: 'BCP 47; must be one of `languages`' })
  @Optional() @IsLanguageTag()
  defaultLanguage?: string;

  @ApiPropertyOptional({ example: ['en', 'hi'], type: [String], description: 'Enabled languages (BCP 47), 1-20' })
  @Optional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsLanguageTag({ each: true })
  languages?: string[];
}

// ── Branding ─────────────────────────────────────────────────────────────
export class UpdateBrandingDto {
  @ApiPropertyOptional({ nullable: true }) @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  logoUrl?: string | null;

  @ApiPropertyOptional({ nullable: true, description: 'Logo for dark backgrounds' })
  @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  logoDarkUrl?: string | null;

  @ApiPropertyOptional({ nullable: true }) @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  faviconUrl?: string | null;

  @ApiPropertyOptional({ example: '#4F46E5' }) @Optional() @Matches(HEX_COLOR, { message: 'primaryColor must be #RRGGBB' })
  primaryColor?: string;

  @ApiPropertyOptional({ example: '#0EA5E9' }) @Optional() @Matches(HEX_COLOR, { message: 'secondaryColor must be #RRGGBB' })
  secondaryColor?: string;

  @ApiPropertyOptional({ example: '#F59E0B' }) @Optional() @Matches(HEX_COLOR, { message: 'accentColor must be #RRGGBB' })
  accentColor?: string;

  @ApiPropertyOptional({ nullable: true, example: 'Inter' }) @Nullable() @Trim() @IsString() @Length(1, 100)
  fontFamily?: string | null;

  @ApiPropertyOptional({ nullable: true, maxLength: 1000 }) @Nullable() @IsString() @MaxLength(1000)
  emailFooter?: string | null;
}

// ── Business hours / working days ───────────────────────────────────────
export class BusinessHourDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday … 6 = Saturday' })
  @IsInt() @Min(0) @Max(6)
  dayOfWeek!: number;

  @ApiProperty() @IsBoolean()
  isWorkingDay!: boolean;

  @ApiPropertyOptional({ example: '09:00', nullable: true, description: 'Required when isWorkingDay' })
  @ValidateIf((o: BusinessHourDto) => o.isWorkingDay === true || (o.opensAt !== undefined && o.opensAt !== null))
  @Matches(TIME_OF_DAY, { message: 'opensAt must be HH:mm (24h)' })
  opensAt?: string | null;

  @ApiPropertyOptional({ example: '17:00', nullable: true, description: 'Required when isWorkingDay; after opensAt' })
  @ValidateIf((o: BusinessHourDto) => o.isWorkingDay === true || (o.closesAt !== undefined && o.closesAt !== null))
  @Matches(TIME_OF_DAY, { message: 'closesAt must be HH:mm (24h)' })
  closesAt?: string | null;
}

export class UpdateBusinessHoursDto {
  @ApiProperty({ type: [BusinessHourDto], description: 'Exactly 7 entries, one per dayOfWeek 0-6' })
  @IsArray() @ArrayMinSize(7) @ArrayMaxSize(7)
  @ValidateNested({ each: true }) @Type(() => BusinessHourDto)
  days!: BusinessHourDto[];
}

export class UpdateWorkingDaysDto {
  @ApiProperty({ example: [1, 2, 3, 4, 5], type: [Number], description: 'Days of week that are working days (0 = Sunday)' })
  @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  workingDays!: number[];
}

// ── Holidays ─────────────────────────────────────────────────────────────
export class CreateHolidayDto {
  @ApiProperty({ example: 'Diwali', maxLength: 100 }) @Trim() @IsString() @Length(1, 100)
  name!: string;

  @ApiProperty({ example: '2026-11-08', description: 'YYYY-MM-DD' })
  @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @ApiPropertyOptional({ default: false, description: 'Repeats every year on the same month/day' })
  @IsOptional() @IsBoolean()
  recurring?: boolean;

  @ApiPropertyOptional({ nullable: true, maxLength: 500 }) @Nullable() @IsString() @MaxLength(500)
  description?: string | null;
}

export class UpdateHolidayDto {
  @ApiPropertyOptional({ maxLength: 100 }) @Optional() @Trim() @IsString() @Length(1, 100)
  name?: string;

  @ApiPropertyOptional({ example: '2026-11-08' }) @Optional() @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date?: string;

  @ApiPropertyOptional() @Optional() @IsBoolean()
  recurring?: boolean;

  @ApiPropertyOptional({ nullable: true }) @Nullable() @IsString() @MaxLength(500)
  description?: string | null;
}

export class ListHolidaysQueryDto {
  @ApiPropertyOptional({ example: 2026, description: 'Only holidays occurring in this year (recurring ones projected)' })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2200)
  year?: number;
}

// ── Settings ─────────────────────────────────────────────────────────────
export class UpdateSettingsDto {
  @ApiPropertyOptional({ enum: DATE_FORMATS }) @Optional() @IsIn(DATE_FORMATS)
  dateFormat?: (typeof DATE_FORMATS)[number];

  @ApiPropertyOptional({ enum: TIME_FORMATS }) @Optional() @IsIn(TIME_FORMATS)
  timeFormat?: (typeof TIME_FORMATS)[number];

  @ApiPropertyOptional({ minimum: 0, maximum: 6, description: '0 = Sunday' }) @Optional() @IsInt() @Min(0) @Max(6)
  weekStartsOn?: number;

  @ApiPropertyOptional({ minimum: 1, maximum: 12 }) @Optional() @IsInt() @Min(1) @Max(12)
  fiscalYearStartMonth?: number;

  @ApiPropertyOptional() @Optional() @IsBoolean()
  allowMemberInvites?: boolean;

  @ApiPropertyOptional({ type: [String], example: ['acme.com'], description: 'Empty = any domain' })
  @Optional()
  @Transform(({ value }) =>
    Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)) : value,
  )
  @IsArray() @ArrayMaxSize(50) @ArrayUnique() @IsFQDN({}, { each: true })
  allowedEmailDomains?: string[];
}

// ── Branding assets (logo upload) ────────────────────────────────────────
export const BRANDING_ASSETS = ['logo', 'logoDark', 'favicon'] as const;
export type BrandingAsset = (typeof BRANDING_ASSETS)[number];

export class BrandingAssetQueryDto {
  @ApiPropertyOptional({ enum: BRANDING_ASSETS, default: 'logo' })
  @IsOptional() @IsIn(BRANDING_ASSETS)
  variant?: BrandingAsset;
}
