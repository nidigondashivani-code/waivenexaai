import { IsIn, IsISO8601, IsOptional, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { CREDIT_FEATURE_KEYS, CREDIT_KINDS } from '#app/constants/billing/credits.js';

export const USAGE_RANGES = ['daily', 'weekly', 'monthly'] as const;

export class ListCreditTransactionsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn([...CREDIT_FEATURE_KEYS, 'plan', 'top_up'])
  feature?: string;

  @IsOptional() @IsIn(CREDIT_KINDS)
  kind?: string;

  @IsOptional() @IsUUID()
  userId?: string;

  @IsOptional() @IsISO8601()
  from?: string;

  @IsOptional() @IsISO8601()
  to?: string;
}

export class CreditUsageQueryDto {
  @IsOptional() @IsIn(USAGE_RANGES)
  range: (typeof USAGE_RANGES)[number] = 'daily';

  @IsOptional() @IsUUID()
  userId?: string;
}

export class MyCreditUsageQueryDto {
  @IsOptional() @IsIn(USAGE_RANGES)
  range: (typeof USAGE_RANGES)[number] = 'daily';
}
