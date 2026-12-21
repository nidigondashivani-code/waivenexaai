import { ArrayMaxSize, IsArray, IsBoolean, IsIn, IsInt, IsObject, IsOptional, IsString, IsUUID, Length, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { PLAN_IDS } from '#app/constants/billing/plans.js';

export const ORGANIZATION_STATUSES = ['ACTIVE', 'SUSPENDED'] as const;
export const PLATFORM_ORGANIZATION_SORT = ['createdAt', 'name', 'status'] as const;

export class ListPlatformOrganizationsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(ORGANIZATION_STATUSES)
  status?: (typeof ORGANIZATION_STATUSES)[number];

  @IsOptional() @IsIn(PLAN_IDS)
  plan?: (typeof PLAN_IDS)[number];

  @IsOptional() @IsIn(PLATFORM_ORGANIZATION_SORT)
  declare sort?: (typeof PLATFORM_ORGANIZATION_SORT)[number];
}

export class SuspendOrganizationDto {
  @Trim() @IsString() @Length(3, 500)
  reason!: string;
}

export class GrantCreditsDto {
  @IsInt() @Min(1) @Max(100_000_000)
  amount!: number;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  reason?: string;
}

export class UpdatePlanDto {
  @IsOptional() @Trim() @IsString() @Length(2, 60)
  name?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string;

  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000)
  monthlyCredits?: number;

  @IsOptional() @IsInt() @Min(0) @Max(1_000_000_000)
  aiRequests?: number;

  @IsOptional() @IsInt() @Min(0) @Max(100_000_000)
  voiceMinutes?: number;

  @IsOptional() @IsInt() @Min(0) @Max(1_000_000)
  storageGb?: number;

  /** null = unlimited */
  @IsOptional() @ValidateIf((_o, v) => v !== null) @IsInt() @Min(1) @Max(1_000_000)
  userLimit?: number | null;

  @IsOptional() @IsArray() @ArrayMaxSize(40) @IsString({ each: true }) @MaxLength(160, { each: true })
  features?: string[];

  @IsOptional() @IsBoolean()
  active?: boolean;
}

export class PlatformAuditQueryDto extends PaginationQueryDto {
  @IsOptional() @IsUUID()
  organizationId?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(60)
  module?: string;
}

export class UpdatePlatformSettingsDto {
  /** Keys and values to store; a null value removes the key */
  @IsObject()
  settings!: Record<string, unknown>;
}
