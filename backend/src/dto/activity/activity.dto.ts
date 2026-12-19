import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { Trim } from '#app/validators/common/transforms.js';

export const ACTIVITY_CATEGORIES = ['AUTH', 'USER', 'ORGANIZATION', 'API', 'SYSTEM', 'SECURITY'] as const;
export type ActivityCategoryValue = (typeof ACTIVITY_CATEGORIES)[number];
export const ACTIVITY_SORT = ['createdAt', 'category', 'action'] as const;

/** Filters shared by the list and the CSV export. */
export class ActivityFilterDto extends PaginationQueryDto {
  @IsOptional() @IsIn(ACTIVITY_CATEGORIES)
  category?: ActivityCategoryValue;

  @IsOptional() @IsUUID()
  actorUserId?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(80) @Matches(/^[a-z0-9_.-]+$/i, { message: 'action must be a dotted action name' })
  action?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(80)
  targetId?: string;

  @IsOptional() @IsISO8601()
  from?: string;

  @IsOptional() @IsISO8601()
  to?: string;

  @IsOptional() @IsIn(ACTIVITY_SORT)
  declare sort?: (typeof ACTIVITY_SORT)[number];
}
