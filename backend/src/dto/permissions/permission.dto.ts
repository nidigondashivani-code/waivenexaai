import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { PERMISSION_KEY_PATTERN } from '#app/constants/rbac.js';
import { Trim } from '#app/validators/common/transforms.js';

const KEY_MESSAGE = 'Use "<resource>:<action>" with lower-case letters, digits and dashes, e.g. "reports:approve"';

export class CreatePermissionDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  key!: string;

  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @Trim() @IsString() @Length(2, 60)
  module!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export class UpdatePermissionDto {
  @IsOptional() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @IsOptional() @Trim() @IsString() @Length(2, 60)
  module?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export const OVERRIDE_EFFECTS = ['ALLOW', 'DENY'] as const;

export class SetOverrideDto {
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;

  @IsIn(OVERRIDE_EFFECTS)
  effect!: (typeof OVERRIDE_EFFECTS)[number];
}

export class RemoveOverrideQueryDto {
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;
}

export class MatrixChangeDto {
  @IsUUID()
  roleId!: string;

  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;

  @IsBoolean()
  granted!: boolean;
}

export class UpdateMatrixDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => MatrixChangeDto)
  changes!: MatrixChangeDto[];
}
