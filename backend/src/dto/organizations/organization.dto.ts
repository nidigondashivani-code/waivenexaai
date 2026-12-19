import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { OrganizationSize } from '#app/prisma/generated/prisma/enums.js';
import { Trim } from '#app/validators/common/transforms.js';
import { SLUG_PATTERN } from '#app/utils/slug.js';
import { IsCountryCode, IsCurrencyCode, IsLanguageTag, IsTimeZone } from '#app/validators/common/locale.validators.js';

const Upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

export class CreateOrganizationDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;

  @IsOptional()
  @Trim()
  @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @IsOptional()
  @IsEnum(OrganizationSize)
  size?: OrganizationSize;

  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  industry?: string;

  @IsOptional()
  @Upper()
  @IsCountryCode()
  country?: string;

  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @IsOptional()
  @Upper()
  @IsCurrencyCode()
  currency?: string;

  @IsOptional()
  @IsLanguageTag()
  defaultLanguage?: string;
}
