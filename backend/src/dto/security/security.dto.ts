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
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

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
  @IsOptional() @IsBoolean()
  require2fa?: boolean;

  @IsOptional() @IsInt() @Min(10) @Max(64)
  passwordMinLength?: number;

  @IsOptional() @IsBoolean() passwordRequireUpper?: boolean;
  @IsOptional() @IsBoolean() passwordRequireLower?: boolean;
  @IsOptional() @IsBoolean() passwordRequireNumber?: boolean;
  @IsOptional() @IsBoolean() passwordRequireSymbol?: boolean;

  @nullable() @IsInt() @Min(7) @Max(730)
  passwordExpiryDays?: number | null;

  @nullable() @IsInt() @Min(30) @Max(43200)
  sessionTimeoutMinutes?: number | null;

  @nullable() @IsInt() @Min(1) @Max(100)
  maxSessionsPerUser?: number | null;

  @IsOptional() @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(LOGIN_METHODS, { each: true })
  allowedLoginMethods?: LoginMethod[];
}

export class UpdateIpAllowlistDto {
  @trimEach() @IsArray() @ArrayMaxSize(200) @ArrayUnique() @IsString({ each: true }) @MaxLength(64, { each: true })
  ipAllowlist!: string[];
}

export class UpdateDomainsDto {
  @lowerTrimEach() @IsArray() @ArrayMaxSize(100) @ArrayUnique()
  @Matches(DOMAIN_PATTERN, { each: true, message: 'each domain must look like acme.com' })
  allowedDomains!: string[];
}

export class UpdateSsoDto {
  @IsIn(['oidc', 'saml'])
  protocol!: 'oidc' | 'saml';

  @Trim() @IsString() @MaxLength(500) @Matches(/^https:\/\/[^\s]+$/, { message: 'issuer must be an https:// URL' })
  issuer!: string;

  @Trim() @IsString() @MaxLength(255) @Matches(/^\S+$/, { message: 'clientId must not contain spaces' })
  clientId!: string;

  @IsOptional() @IsString() @MaxLength(1000)
  clientSecret?: string;

  @IsOptional() @IsBoolean()
  enabled?: boolean;

  @IsOptional() @IsBoolean()
  autoProvision?: boolean;

  @IsOptional() @IsBoolean()
  enforced?: boolean;
}

export class CreateBlockedIpDto {
  @Trim() @IsString() @MaxLength(64)
  cidr!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(200)
  reason?: string | null;

  @nullable() @Type(() => Date) @IsDate() @MinDate(() => new Date(), { message: 'expiresAt must be in the future' })
  expiresAt?: Date | null;
}

export class ListMemberSessionsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  userId?: string;
}

export class RevokeUserSessionsDto {
  @IsUUID()
  userId!: string;
}

export class LoginHistoryQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  userId?: string;

  @IsOptional() @IsIn(['success', 'failed'])
  status?: 'success' | 'failed';
}
