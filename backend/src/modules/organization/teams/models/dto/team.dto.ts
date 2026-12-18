import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsOptional, IsString, IsUUID, Length, MaxLength, ValidateIf } from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';

export class CreateTeamDto {
  @ApiProperty({ example: 'Platform', minLength: 2, maxLength: 80 })
  @Trim() @IsString() @Length(2, 80)
  name!: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Department the team belongs to' })
  @IsOptional() @IsUUID()
  departmentId?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true, description: 'Team manager (an active member; added to the team)' })
  @IsOptional() @IsUUID()
  managerUserId?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Initial members (user ids)' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateTeamDto extends PartialType(CreateTeamDto) {
  @ApiPropertyOptional({ example: 'Platform' })
  @ValidateIf((_o, v) => v !== undefined) @Trim() @IsString() @Length(2, 80)
  declare name?: string;
}

export class SetTeamMembersDto {
  @ApiProperty({ type: [String], description: 'The complete member list (replaces the current one)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(1000) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class AddTeamMembersDto {
  @ApiProperty({ type: [String], description: 'Members to add (existing members are kept)' })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];
}

export const TEAM_SORT = ['name', 'createdAt', 'updatedAt'] as const;

export class ListTeamsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: TEAM_SORT, default: 'name' })
  @IsOptional() @IsIn(TEAM_SORT)
  declare sort?: (typeof TEAM_SORT)[number];

  @ApiPropertyOptional({ description: 'Department id, or "none" for teams without a department' })
  @IsOptional() @Transform(({ value }) => (value === '' ? undefined : value))
  @ValidateIf((_o, v) => v !== 'none') @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Only teams this user belongs to' })
  @IsOptional() @IsUUID()
  userId?: string;
}
