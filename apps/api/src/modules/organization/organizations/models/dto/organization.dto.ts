import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEnum, IsOptional, IsString, Length, Matches } from 'class-validator';
import { OrganizationSize } from '#prisma/generated/prisma/enums.js';
import { Trim } from '#common/controllers/http/transforms.js';
import { SLUG_PATTERN } from '#common/services/slug.js';
import {
  IsCountryCode,
  IsCurrencyCode,
  IsLanguageTag,
  IsTimeZone,
} from '#common/services/locale/locale.validators.js';

const Upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));

export class CreateOrganizationDto {
  @ApiProperty({ example: 'Acme Inc', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;

  @ApiPropertyOptional({
    example: 'acme',
    description: 'Globally unique. 3–48 chars, lowercase letters, digits, hyphens. Derived from name when omitted.',
  })
  @IsOptional()
  @Trim()
  @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @ApiPropertyOptional({ enum: OrganizationSize })
  @IsOptional()
  @IsEnum(OrganizationSize)
  size?: OrganizationSize;

  @ApiPropertyOptional({ example: 'Software', maxLength: 100 })
  @IsOptional()
  @Trim()
  @IsString()
  @Length(1, 100)
  industry?: string;

  @ApiPropertyOptional({ example: 'IN', description: 'ISO 3166-1 alpha-2' })
  @IsOptional()
  @Upper()
  @IsCountryCode()
  country?: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', default: 'UTC', description: 'IANA time zone' })
  @IsOptional()
  @IsTimeZone()
  timezone?: string;

  @ApiPropertyOptional({ example: 'INR', default: 'USD', description: 'ISO 4217' })
  @IsOptional()
  @Upper()
  @IsCurrencyCode()
  currency?: string;

  @ApiPropertyOptional({ example: 'en', default: 'en', description: 'BCP 47 language tag' })
  @IsOptional()
  @IsLanguageTag()
  defaultLanguage?: string;
}

export class OrganizationResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ enum: OrganizationSize, nullable: true }) size!: OrganizationSize | null;
  @ApiProperty({ nullable: true, type: String }) industry!: string | null;
  @ApiProperty({ nullable: true, type: String }) legalName!: string | null;
  @ApiProperty({ nullable: true, type: String }) website!: string | null;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ nullable: true, type: String, example: 'IN' }) country!: string | null;
  @ApiProperty({ example: 'Asia/Kolkata' }) timezone!: string;
  @ApiProperty({ example: 'INR' }) currency!: string;
  @ApiProperty({ example: 'en' }) defaultLanguage!: string;
  @ApiProperty({ type: [String], example: ['en', 'hi'] }) languages!: string[];
  @ApiProperty({ enum: ['OWNER', 'ADMIN', 'MANAGER', 'MEMBER', 'VIEWER'], description: "Caller's role" }) role!: string;
  @ApiProperty({ type: String, isArray: true }) permissions!: string[];
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class OrganizationListResponseDto {
  @ApiProperty({ type: () => OrganizationResponseDto, isArray: true })
  organizations!: OrganizationResponseDto[];
}
