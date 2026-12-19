import { PartialType } from '#app/validators/common/partial-type.js';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

export class CreateTeamDto {
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @IsUUID()
  departmentId?: string | null;

  @IsOptional() @IsUUID()
  managerUserId?: string | null;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateTeamDto extends PartialType(CreateTeamDto) {
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  declare name?: string;
}

export class SetTeamMembersDto {
  @IsArray() @ArrayUnique() @ArrayMaxSize(1000) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class AddTeamMembersDto {
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];
}

export const TEAM_SORT = ['name', 'createdAt', 'updatedAt'] as const;

export class ListTeamsQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(TEAM_SORT)
  declare sort?: (typeof TEAM_SORT)[number];

  @IsOptional() @Transform(({ value }) => (value === '' ? undefined : value))
  @ValidateIf((_o, v) => v !== 'none') @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  userId?: string;
}
