import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

const SCOPE_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

export class CreateOAuthAppDto {
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  homepageUrl?: string | null;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsString({ each: true }) @MaxLength(2000, { each: true })
  redirectUris!: string[];

  @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];
}

export class UpdateOAuthAppDto {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  name?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  homepageUrl?: string | null;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsString({ each: true }) @MaxLength(2000, { each: true })
  redirectUris?: string[];

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes?: string[];
}

export class CreatePersonalTokenDto {
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];

  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;

export class ListApiLogsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(HTTP_METHODS)
  method?: (typeof HTTP_METHODS)[number];

  @IsOptional() @IsIn(STATUS_CLASSES)
  statusClass?: (typeof STATUS_CLASSES)[number];

  @IsOptional() @IsUUID()
  apiKeyId?: string;

  @IsOptional() @IsISO8601()
  from?: string;

  @IsOptional() @IsISO8601()
  to?: string;
}
