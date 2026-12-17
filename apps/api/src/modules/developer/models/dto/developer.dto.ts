import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsISO8601, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

const SCOPE_PATTERN = /^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/;

export class CreateOAuthAppDto {
  @ApiProperty({ example: 'Acme Helpdesk', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ example: 'https://helpdesk.acme.com', nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  homepageUrl?: string | null;

  @ApiProperty({ type: [String], example: ['https://helpdesk.acme.com/oauth/callback'], description: 'Exact redirect URIs (https, or http on localhost)' })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsString({ each: true }) @MaxLength(2000, { each: true })
  redirectUris!: string[];

  @ApiProperty({ type: [String], example: ['member:read'], description: 'Permissions the app may request (ones you hold)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];
}

export class UpdateOAuthAppDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  name?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  homepageUrl?: string | null;

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayMaxSize(10) @ArrayUnique() @IsString({ each: true }) @MaxLength(2000, { each: true })
  redirectUris?: string[];

  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes?: string[];
}

export class CreatePersonalTokenDto {
  @ApiProperty({ example: 'Local scripts', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiProperty({ type: [String], example: ['member:read'], description: 'Caps the token: it can never exceed your own permissions either' })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsString({ each: true }) @Matches(SCOPE_PATTERN, { each: true, message: 'Each scope must look like "resource:action"' })
  scopes!: string[];

  @ApiPropertyOptional({ format: 'date-time', nullable: true })
  @IsOptional() @IsISO8601()
  expiresAt?: string | null;
}

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
export const STATUS_CLASSES = ['2xx', '3xx', '4xx', '5xx'] as const;

export class ListApiLogsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: HTTP_METHODS })
  @IsOptional() @IsIn(HTTP_METHODS)
  method?: (typeof HTTP_METHODS)[number];

  @ApiPropertyOptional({ enum: STATUS_CLASSES })
  @IsOptional() @IsIn(STATUS_CLASSES)
  statusClass?: (typeof STATUS_CLASSES)[number];

  @ApiPropertyOptional({ format: 'uuid', description: 'Only requests made with this key / token' })
  @IsOptional() @IsUUID()
  apiKeyId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional() @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional() @IsISO8601()
  to?: string;
}
