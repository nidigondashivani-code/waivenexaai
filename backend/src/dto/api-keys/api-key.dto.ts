import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsISO8601, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

const SCOPE_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

export class CreateApiKeyDto {
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];

  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export class UpdateApiKeyDto {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  name?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes?: string[];

  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export const API_KEY_STATUSES = ['active', 'revoked', 'expired'] as const;
export type ApiKeyStatus = (typeof API_KEY_STATUSES)[number];
export const API_KEY_SORT = ['name', 'createdAt', 'lastUsedAt', 'usageCount', 'expiresAt'] as const;

export class ListApiKeysQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(API_KEY_STATUSES)
  status?: ApiKeyStatus;

  @IsOptional() @IsIn(API_KEY_SORT)
  declare sort?: (typeof API_KEY_SORT)[number];
}
