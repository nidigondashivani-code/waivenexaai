import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { Trim } from '#common/controllers/http/transforms.js';

export const ACTIVITY_CATEGORIES = ['AUTH', 'USER', 'ORGANIZATION', 'API', 'SYSTEM', 'SECURITY'] as const;
export type ActivityCategoryValue = (typeof ACTIVITY_CATEGORIES)[number];
export const ACTIVITY_SORT = ['createdAt', 'category', 'action'] as const;

/** Filters shared by the list and the CSV export. */
export class ActivityFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ACTIVITY_CATEGORIES })
  @IsOptional() @IsIn(ACTIVITY_CATEGORIES)
  category?: ActivityCategoryValue;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only entries by this user' })
  @IsOptional() @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({ example: 'user.invited', description: 'Exact action, or a prefix ending in "." (e.g. "user.")' })
  @IsOptional() @Trim() @IsString() @MaxLength(80) @Matches(/^[a-z0-9_.-]+$/i, { message: 'action must be a dotted action name' })
  action?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only entries about this target' })
  @IsOptional() @Trim() @IsString() @MaxLength(80)
  targetId?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Inclusive lower bound' })
  @IsOptional() @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'Inclusive upper bound (a bare date means the end of that day)' })
  @IsOptional() @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ enum: ACTIVITY_SORT, default: 'createdAt' })
  @IsOptional() @IsIn(ACTIVITY_SORT)
  declare sort?: (typeof ACTIVITY_SORT)[number];
}
