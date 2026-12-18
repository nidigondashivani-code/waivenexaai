import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsDate,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinDate,
  ValidateIf,
} from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

export const LOGIN_METHODS = ['password', 'google', 'microsoft', 'github', 'sso'] as const;
export type LoginMethod = (typeof LOGIN_METHODS)[number];

/** e.g. "acme.com", "mail.acme.co.uk" */
export const DOMAIN_PATTERN = /^(?=.{3,253}$)(?!-)[a-z0-9-]{1,63}(?<!-)(\.(?!-)[a-z0-9-]{1,63}(?<!-))*\.[a-z]{2,63}$/;

const lowerTrimEach = () =>
  Transform(({ value }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)) : value));
const trimEach = () => Transform(({ value }) => (Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim() : v)) : value));

/** `null` clears; `undefined` leaves unchanged. */
const nullable = () => ValidateIf((_o, v) => v !== null && v !== undefined);

export class UpdateAuthenticationPolicyDto {
  @ApiPropertyOptional({ description: 'Members must turn on 2FA to access the organization' })
  @IsOptional() @IsBoolean()
  require2fa?: boolean;

  @ApiPropertyOptional({ minimum: 10, maximum: 64, description: 'Never below the platform minimum (10)' })
  @IsOptional() @IsInt() @Min(10) @Max(64)
  passwordMinLength?: number;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() passwordRequireUpper?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() passwordRequireLower?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() passwordRequireNumber?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() passwordRequireSymbol?: boolean;

  @ApiPropertyOptional({ nullable: true, minimum: 7, maximum: 730, description: 'Force a password change after N days (null = never)' })
  @nullable() @IsInt() @Min(7) @Max(730)
  passwordExpiryDays?: number | null;

  @ApiPropertyOptional({
    nullable: true,
    minimum: 30,
    maximum: 43200,
    description: 'Sign out sessions idle for this many minutes (null = platform default). At least 30.',
  })
  @nullable() @IsInt() @Min(30) @Max(43200)
  sessionTimeoutMinutes?: number | null;

  @ApiPropertyOptional({ nullable: true, minimum: 1, maximum: 100 })
  @nullable() @IsInt() @Min(1) @Max(100)
  maxSessionsPerUser?: number | null;

  @ApiPropertyOptional({ enum: LOGIN_METHODS, isArray: true })
  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(LOGIN_METHODS, { each: true })
  allowedLoginMethods?: LoginMethod[];
}

export class UpdateIpAllowlistDto {
  @ApiProperty({ type: [String], example: ['203.0.113.0/24', '198.51.100.7'], description: 'Empty = no restriction' })
  @trimEach() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsString({ each: true }) @MaxLength(64, { each: true })
  ipAllowlist!: string[];
}

export class UpdateDomainsDto {
  @ApiProperty({ type: [String], example: ['acme.com'], description: 'Only these email domains may be invited or join (empty = any)' })
  @lowerTrimEach() @IsArray() @ArrayMaxSize(100) @ArrayUnique()
  @Matches(DOMAIN_PATTERN, { each: true, message: 'each domain must look like acme.com' })
  allowedDomains!: string[];
}

export class UpdateSsoDto {
  @ApiProperty({ enum: ['oidc', 'saml'] })
  @IsIn(['oidc', 'saml'])
  protocol!: 'oidc' | 'saml';

  @ApiProperty({ example: 'https://login.acme.com', description: 'OIDC issuer URL (https)' })
  @Trim() @IsString() @MaxLength(500) @Matches(/^https:\/\/[^\s]+$/, { message: 'issuer must be an https:// URL' })
  issuer!: string;

  @ApiProperty({ example: 'wavenexa-dashboard' })
  @Trim() @IsString() @MaxLength(255) @Matches(/^\S+$/, { message: 'clientId must not contain spaces' })
  clientId!: string;

  @ApiPropertyOptional({ description: 'Required the first time; omit to keep the stored secret. Never returned.' })
  @IsOptional() @IsString() @MaxLength(1000)
  clientSecret?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Create accounts on first SSO sign-in' })
  @IsOptional() @IsBoolean()
  autoProvision?: boolean;

  @ApiPropertyOptional({ default: false, description: 'Every member must sign in with SSO' })
  @IsOptional() @IsBoolean()
  enforced?: boolean;
}

export class CreateBlockedIpDto {
  @ApiProperty({ example: '203.0.113.0/24', description: 'Single IPv4/IPv6 address or CIDR range' })
  @Trim() @IsString() @MaxLength(64)
  cidr!: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional() @Trim() @IsString() @MaxLength(200)
  reason?: string | null;

  @ApiPropertyOptional({ type: String, format: 'date-time', nullable: true, description: 'Unblock automatically at this time' })
  @nullable() @Type(() => Date) @IsDate() @MinDate(() => new Date(), { message: 'expiresAt must be in the future' })
  expiresAt?: Date | null;
}

export class ListMemberSessionsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Only this member' })
  @IsOptional() @IsUUID()
  userId?: string;
}

export class RevokeUserSessionsDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  userId!: string;
}

export class LoginHistoryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ enum: ['success', 'failed'] })
  @IsOptional() @IsIn(['success', 'failed'])
  status?: 'success' | 'failed';
}
