import { IsIn, IsISO8601, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { Trim } from '#app/validators/common/transforms.js';

export const AUDIT_ACTIONS = ['CREATE', 'UPDATE', 'DELETE'] as const;
export const AUDIT_SORT = ['createdAt', 'module', 'entityType', 'action'] as const;

const NAME = /^[A-Za-z0-9_.-]+$/;

export class AuditFilterDto extends PaginationQueryDto {
  @IsOptional() @Trim() @IsString() @MaxLength(60) @Matches(NAME, { message: 'module is invalid' })
  module?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(60) @Matches(NAME, { message: 'entityType is invalid' })
  entityType?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(80)
  entityId?: string;

  @IsOptional() @IsIn(AUDIT_ACTIONS)
  action?: (typeof AUDIT_ACTIONS)[number];

  @IsOptional() @IsUUID()
  actorUserId?: string;

  @IsOptional() @IsISO8601()
  from?: string;

  @IsOptional() @IsISO8601()
  to?: string;

  @IsOptional() @IsIn(AUDIT_SORT)
  declare sort?: (typeof AUDIT_SORT)[number];
}
