import { PartialType } from '#app/validators/common/partial-type.js';
import { Transform } from 'class-transformer';
import { IsBoolean, IsIn, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { IsCountryCode, IsTimeZone } from '#app/validators/common/locale.validators.js';

const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));
const Upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const Present = () => ValidateIf((_o, v) => v !== undefined);

export class CreateLocationDto {
  @Trim() @IsString() @Length(2, 100)
  name!: string;

  @Trim() @IsString() @Length(1, 200)
  addressLine1!: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(200)
  addressLine2?: string | null;

  @Trim() @IsString() @Length(1, 100)
  city!: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  region?: string | null;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(20)
  postalCode?: string | null;

  @Upper() @IsCountryCode()
  country!: string;

  @IsOptional() @EmptyToNull() @IsTimeZone()
  timezone?: string | null;

  @IsOptional() @EmptyToNull() @Trim() @Matches(/^\+[1-9]\d{6,14}$/, { message: 'phone must be in E.164 format, e.g. +918041234567' })
  phone?: string | null;

  @IsOptional() @IsBoolean()
  isPrimary?: boolean;
}

export class UpdateLocationDto extends PartialType(CreateLocationDto) {
  @Present() @Trim() @IsString() @Length(2, 100)
  declare name?: string;

  @Present() @Trim() @IsString() @Length(1, 200)
  declare addressLine1?: string;

  @Present() @Trim() @IsString() @Length(1, 100)
  declare city?: string;

  @Present() @Upper() @IsCountryCode()
  declare country?: string;
}

export const LOCATION_SORT = ['name', 'city', 'country', 'createdAt', 'updatedAt'] as const;

export class ListLocationsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(LOCATION_SORT)
  declare sort?: (typeof LOCATION_SORT)[number];
}
