import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { PERMISSION_KEY_PATTERN } from '#common/services/rbac/rbac.js';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

export const ROLE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,49}$/;

export class CreateRoleDto {
  @ApiProperty({ example: 'Support Lead', minLength: 2, maxLength: 60 })
  @Trim() @IsString() @Length(2, 60)
  name!: string;

  @ApiPropertyOptional({ example: 'support-lead', description: 'Stable machine key (derived from the name when omitted); immutable' })
  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value))
  @IsString() @Matches(ROLE_KEY_PATTERN, { message: 'Use 2–50 lower-case letters, digits and dashes, starting with a letter' })
  key?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ example: '#2563EB', description: 'Badge colour (#RRGGBB)' })
  @IsOptional() @IsString() @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Use a hex colour like #2563EB' })
  color?: string;

  @ApiPropertyOptional({ type: [String], example: ['member:read', 'team:update'], description: 'System or custom permission keys' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500)
  @IsString({ each: true }) @Matches(PERMISSION_KEY_PATTERN, { each: true, message: 'Each permission must look like "<resource>:<action>"' })
  permissions?: string[];
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {
  @ApiPropertyOptional({ example: 'Support Lead' })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 60)
  declare name?: string;
}

export class DuplicateRoleDto {
  @ApiPropertyOptional({ example: 'Support Lead (EU)', description: 'Defaults to "<name> (copy)"' })
  @IsOptional() @Trim() @IsString() @Length(2, 60)
  name?: string;
}

export class AssignRoleDto {
  @ApiProperty({ type: [String], description: 'Members to give this role' })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class RoleMembersQueryDto extends PaginationQueryDto {}
