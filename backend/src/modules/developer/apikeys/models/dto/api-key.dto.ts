import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsISO8601, IsOptional, IsString, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

const SCOPE_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

export class CreateApiKeyDto {
  @ApiProperty({ example: 'CI pipeline', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiProperty({ type: [String], example: ['member:read', 'department:read'], description: 'Permission keys the key may use (must be ones you hold)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: 'Optional expiry (must be in the future)' })
  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export class UpdateApiKeyDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes?: string[];

  @ApiPropertyOptional({ format: 'date-time', nullable: true, description: 'null removes the expiry' })
  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export const API_KEY_STATUSES = ['active', 'revoked', 'expired'] as const;
export type ApiKeyStatus = (typeof API_KEY_STATUSES)[number];
export const API_KEY_SORT = ['name', 'createdAt', 'lastUsedAt', 'usageCount', 'expiresAt'] as const;

export class ListApiKeysQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: API_KEY_STATUSES })
  @IsOptional() @IsIn(API_KEY_STATUSES)
  status?: ApiKeyStatus;

  @ApiPropertyOptional({ enum: API_KEY_SORT, default: 'createdAt' })
  @IsOptional() @IsIn(API_KEY_SORT)
  declare sort?: (typeof API_KEY_SORT)[number];
}
