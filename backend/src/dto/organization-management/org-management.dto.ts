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
import { OrganizationSize } from '#app/prisma/generated/prisma/enums.js';
import { Trim } from '#app/validators/common/transforms.js';
import { SLUG_PATTERN } from '#app/utils/slug.js';
import { HEX_COLOR, ISO_DATE, IsCountryCode, IsCurrencyCode, IsLanguageTag, IsTimeZone, TIME_OF_DAY } from '#app/validators/common/locale.validators.js';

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
  @Optional() @Trim() @IsString() @Length(2, 100)
  name?: string;

  @Optional() @Trim() @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @Nullable() @IsEnum(OrganizationSize)
  size?: OrganizationSize | null;

  @Nullable() @Trim() @IsString() @Length(1, 100)
  industry?: string | null;

  @Nullable() @Trim() @IsString() @Length(1, 200)
  legalName?: string | null;

  @Nullable() @Trim() @IsUrl(HTTPS_URL) @MaxLength(2048)
  website?: string | null;

  @Nullable() @Trim() @IsString() @MaxLength(1000)
  description?: string | null;
}

// ── Localization (country / timezone / currency / languages) ─────────────
export class UpdateLocalizationDto {
  @Nullable() @Upper() @IsCountryCode()
  country?: string | null;

  @Optional() @IsTimeZone()
  timezone?: string;

  @Optional() @Upper() @IsCurrencyCode()
  currency?: string;

  @Optional() @IsLanguageTag()
  defaultLanguage?: string;

  @Optional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @IsLanguageTag({ each: true })
  languages?: string[];
}

// ── Branding ─────────────────────────────────────────────────────────────
export class UpdateBrandingDto {
  @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  logoUrl?: string | null;

  @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  logoDarkUrl?: string | null;

  @Nullable() @IsUrl(HTTPS_URL) @MaxLength(2048)
  faviconUrl?: string | null;

  @Optional() @Matches(HEX_COLOR, { message: 'primaryColor must be #RRGGBB' })
  primaryColor?: string;

  @Optional() @Matches(HEX_COLOR, { message: 'secondaryColor must be #RRGGBB' })
  secondaryColor?: string;

  @Optional() @Matches(HEX_COLOR, { message: 'accentColor must be #RRGGBB' })
  accentColor?: string;

  @Nullable() @Trim() @IsString() @Length(1, 100)
  fontFamily?: string | null;

  @Nullable() @IsString() @MaxLength(1000)
  emailFooter?: string | null;
}

// ── Business hours / working days ───────────────────────────────────────
export class BusinessHourDto {
  @IsInt() @Min(0) @Max(6)
  dayOfWeek!: number;

  @IsBoolean()
  isWorkingDay!: boolean;

  @ValidateIf((o: BusinessHourDto) => o.isWorkingDay === true || (o.opensAt !== undefined && o.opensAt !== null))
  @Matches(TIME_OF_DAY, { message: 'opensAt must be HH:mm (24h)' })
  opensAt?: string | null;

  @ValidateIf((o: BusinessHourDto) => o.isWorkingDay === true || (o.closesAt !== undefined && o.closesAt !== null))
  @Matches(TIME_OF_DAY, { message: 'closesAt must be HH:mm (24h)' })
  closesAt?: string | null;
}

export class UpdateBusinessHoursDto {
  @IsArray() @ArrayMinSize(7) @ArrayMaxSize(7)
  @ValidateNested({ each: true }) @Type(() => BusinessHourDto)
  days!: BusinessHourDto[];
}

export class UpdateWorkingDaysDto {
  @IsArray() @ArrayMaxSize(7) @ArrayUnique() @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  workingDays!: number[];
}

// ── Holidays ─────────────────────────────────────────────────────────────
export class CreateHolidayDto {
  @Trim() @IsString() @Length(1, 100)
  name!: string;

  @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date!: string;

  @IsOptional() @IsBoolean()
  recurring?: boolean;

  @Nullable() @IsString() @MaxLength(500)
  description?: string | null;
}

export class UpdateHolidayDto {
  @Optional() @Trim() @IsString() @Length(1, 100)
  name?: string;

  @Optional() @Matches(ISO_DATE, { message: 'date must be YYYY-MM-DD' })
  date?: string;

  @Optional() @IsBoolean()
  recurring?: boolean;

  @Nullable() @IsString() @MaxLength(500)
  description?: string | null;
}

export class ListHolidaysQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1900) @Max(2200)
  year?: number;
}

// ── Settings ─────────────────────────────────────────────────────────────
export class UpdateSettingsDto {
  @Optional() @IsIn(DATE_FORMATS)
  dateFormat?: (typeof DATE_FORMATS)[number];

  @Optional() @IsIn(TIME_FORMATS)
  timeFormat?: (typeof TIME_FORMATS)[number];

  @Optional() @IsInt() @Min(0) @Max(6)
  weekStartsOn?: number;

  @Optional() @IsInt() @Min(1) @Max(12)
  fiscalYearStartMonth?: number;

  @Optional() @IsBoolean()
  allowMemberInvites?: boolean;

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
  @IsOptional() @IsIn(BRANDING_ASSETS)
  variant?: BrandingAsset;
}
