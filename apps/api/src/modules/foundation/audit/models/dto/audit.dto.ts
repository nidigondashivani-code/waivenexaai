import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { Trim } from '#common/controllers/http/transforms.js';

export const AUDIT_ACTIONS = ['CREATE', 'UPDATE', 'DELETE'] as const;
export const AUDIT_SORT = ['createdAt', 'module', 'entityType', 'action'] as const;

const NAME = /^[A-Za-z0-9_.-]+$/;

export class AuditFilterDto extends PaginationQueryDto {
  @ApiPropertyOptional({ example: 'departments', description: 'Foundation module' })
  @IsOptional() @Trim() @IsString() @MaxLength(60) @Matches(NAME, { message: 'module is invalid' })
  module?: string;

  @ApiPropertyOptional({ example: 'Department' })
  @IsOptional() @Trim() @IsString() @MaxLength(60) @Matches(NAME, { message: 'entityType is invalid' })
  entityType?: string;

  @ApiPropertyOptional({ description: 'Changes to one record' })
  @IsOptional() @Trim() @IsString() @MaxLength(80)
  entityId?: string;

  @ApiPropertyOptional({ enum: AUDIT_ACTIONS })
  @IsOptional() @IsIn(AUDIT_ACTIONS)
  action?: (typeof AUDIT_ACTIONS)[number];

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  actorUserId?: string;

  @ApiPropertyOptional({ format: 'date-time' })
  @IsOptional() @IsISO8601()
  from?: string;

  @ApiPropertyOptional({ format: 'date-time', description: 'A bare date means the end of that day' })
  @IsOptional() @IsISO8601()
  to?: string;

  @ApiPropertyOptional({ enum: AUDIT_SORT, default: 'createdAt' })
  @IsOptional() @IsIn(AUDIT_SORT)
  declare sort?: (typeof AUDIT_SORT)[number];
}
