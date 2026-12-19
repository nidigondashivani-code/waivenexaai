import { PartialType } from '#app/validators/common/partial-type.js';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateIf } from 'class-validator';
import { PERMISSION_KEY_PATTERN } from '#app/constants/rbac.js';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export const ROLE_KEY_PATTERN = /^[a-z][a-z0-9-]{1,49}$/;

export class CreateRoleDto {
  @Trim() @IsString() @Length(2, 60)
  name!: string;

  @IsOptional() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() || undefined : value))
  @IsString() @Matches(ROLE_KEY_PATTERN, { message: 'Use 2–50 lower-case letters, digits and dashes, starting with a letter' })
  key?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @IsString() @Matches(/^#[0-9a-fA-F]{6}$/, { message: 'Use a hex colour like #2563EB' })
  color?: string;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500)
  @IsString({ each: true }) @Matches(PERMISSION_KEY_PATTERN, { each: true, message: 'Each permission must look like "<resource>:<action>"' })
  permissions?: string[];
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 60)
  declare name?: string;
}

export class DuplicateRoleDto {
  @IsOptional() @Trim() @IsString() @Length(2, 60)
  name?: string;
}

export class AssignRoleDto {
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class RoleMembersQueryDto extends PaginationQueryDto {}
