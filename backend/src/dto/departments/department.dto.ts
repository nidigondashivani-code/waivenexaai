import { PartialType } from '#app/validators/common/partial-type.js';
import { ArrayMaxSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export class CreateDepartmentDto {
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @IsUUID()
  headUserId?: string | null;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateDepartmentDto extends PartialType(CreateDepartmentDto) {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  declare name?: string;
}

export class SetDepartmentMembersDto {
  @IsArray() @ArrayUnique() @ArrayMaxSize(1000) @IsUUID('all', { each: true })
  userIds!: string[];
}

export const DEPARTMENT_SORT = ['name', 'createdAt', 'updatedAt'] as const;

export class ListDepartmentsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(DEPARTMENT_SORT)
  declare sort?: (typeof DEPARTMENT_SORT)[number];
}
