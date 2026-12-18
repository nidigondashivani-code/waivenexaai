import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { IsCountryCode, IsTimeZone } from '#common/services/locale/locale.validators.js';

const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));
const Upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const Present = () => ValidateIf((_o, v) => v !== undefined);

export class CreateLocationDto {
  @ApiProperty({ example: 'Bengaluru HQ', minLength: 2, maxLength: 100 })
  @Trim() @IsString() @Length(2, 100)
  name!: string;

  @ApiProperty({ example: '12 MG Road', maxLength: 200 })
  @Trim() @IsString() @Length(1, 200)
  addressLine1!: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(200)
  addressLine2?: string | null;

  @ApiProperty({ example: 'Bengaluru', maxLength: 100 })
  @Trim() @IsString() @Length(1, 100)
  city!: string;

  @ApiPropertyOptional({ example: 'Karnataka', maxLength: 100, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  region?: string | null;

  @ApiPropertyOptional({ example: '560001', maxLength: 20, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(20)
  postalCode?: string | null;

  @ApiProperty({ example: 'IN', description: 'ISO 3166-1 alpha-2' })
  @Upper() @IsCountryCode()
  country!: string;

  @ApiPropertyOptional({ example: 'Asia/Kolkata', nullable: true, description: "IANA time zone; null uses the organization's" })
  @IsOptional() @EmptyToNull() @IsTimeZone()
  timezone?: string | null;

  @ApiPropertyOptional({ example: '+918041234567', nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone must be in E.164 format, e.g. +918041234567' })
  phone?: string | null;

  @ApiPropertyOptional({ description: 'Make this the primary location (the previous primary is unset)' })
  @IsOptional() @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateLocationDto extends PartialType(CreateLocationDto) {
  @ApiPropertyOptional({ example: 'Bengaluru HQ' })
  @Present() @Trim() @IsString() @Length(2, 100)
  declare name?: string;

  @ApiPropertyOptional({ example: '12 MG Road' })
  @Present() @Trim() @IsString() @Length(1, 200)
  declare addressLine1?: string;

  @ApiPropertyOptional({ example: 'Bengaluru' })
  @Present() @Trim() @IsString() @Length(1, 100)
  declare city?: string;

  @ApiPropertyOptional({ example: 'IN' })
  @Present() @Upper() @IsCountryCode()
  declare country?: string;
}

export const LOCATION_SORT = ['name', 'city', 'country', 'createdAt', 'updatedAt'] as const;

export class ListLocationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: LOCATION_SORT, default: 'name' })
  @IsOptional() @IsIn(LOCATION_SORT)
  declare sort?: (typeof LOCATION_SORT)[number];
}
