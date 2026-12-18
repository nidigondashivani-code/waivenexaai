import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length, Matches, MaxLength, ValidateNested } from 'class-validator';
import { PERMISSION_KEY_PATTERN } from '#common/services/rbac/rbac.js';
import { Trim } from '#common/controllers/http/transforms.js';

const KEY_MESSAGE = 'Use "<resource>:<action>" with lower-case letters, digits and dashes, e.g. "reports:approve"';

export class CreatePermissionDto {
  @ApiProperty({ example: 'reports:approve', description: '"<resource>:<action>"; immutable once created' })
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  key!: string;

  @ApiProperty({ example: 'Approve reports', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiProperty({ example: 'Reports', description: 'Group in the permission matrix', minLength: 2, maxLength: 60 })
  @Trim() @IsString() @Length(2, 60)
  module!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export class UpdatePermissionDto {
  @ApiPropertyOptional({ minLength: 2, maxLength: 80 })
  @IsOptional() @Trim() @IsString() @Length(2, 80)
  name?: string;

  @ApiPropertyOptional({ minLength: 2, maxLength: 60 })
  @IsOptional() @Trim() @IsString() @Length(2, 60)
  module?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export const OVERRIDE_EFFECTS = ['ALLOW', 'DENY'] as const;

export class SetOverrideDto {
  @ApiProperty({ example: 'member:export' })
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;

  @ApiProperty({ enum: OVERRIDE_EFFECTS })
  @IsIn(OVERRIDE_EFFECTS)
  effect!: (typeof OVERRIDE_EFFECTS)[number];
}

export class RemoveOverrideQueryDto {
  @ApiProperty({ example: 'member:export' })
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;
}

export class MatrixChangeDto {
  @ApiProperty({ format: 'uuid', description: 'Custom role id' })
  @IsUUID()
  roleId!: string;

  @ApiProperty({ example: 'member:read' })
  @IsString() @Matches(PERMISSION_KEY_PATTERN, { message: KEY_MESSAGE })
  permission!: string;

  @ApiProperty()
  @IsBoolean()
  granted!: boolean;
}

export class UpdateMatrixDto {
  @ApiProperty({ type: [MatrixChangeDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5000) @ValidateNested({ each: true }) @Type(() => MatrixChangeDto)
  changes!: MatrixChangeDto[];
}
