import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

export class CreateDepartmentDto {
  @ApiProperty({ example: 'Customer Success', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Department head (an active member)' })
  @IsOptional() @IsUUID()
  headUserId?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Initial members (user ids)' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {
  @ApiPropertyOptional({ example: 'Customer Success' })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  declare name?: string;
}

export class SetDepartmentMembersDto {
  @ApiProperty({ type: [String], description: 'The complete member list (replaces the current one)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(1000) @IsUUID('all', { each: true })
  userIds!: string[];
}

export const DEPARTMENT_SORT = ['name', 'createdAt', 'updatedAt'] as const;

export class ListDepartmentsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: DEPARTMENT_SORT, default: 'name' })
  @IsOptional() @IsIn(DEPARTMENT_SORT)
  declare sort?: (typeof DEPARTMENT_SORT)[number];
}
