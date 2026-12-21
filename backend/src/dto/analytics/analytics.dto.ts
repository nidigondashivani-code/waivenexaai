import { IsIn, IsOptional } from 'class-validator';
import { USAGE_RANGES } from '#app/dto/credits/credits.dto.js';

export class AnalyticsQueryDto {
  /** Buckets of the credit-usage series: last 30 days, 12 weeks or 12 months */
  @IsOptional() @IsIn(USAGE_RANGES)
  range: (typeof USAGE_RANGES)[number] = 'daily';
}
