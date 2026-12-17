import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { MemberStatus, MembershipRole } from '#prisma/generated/prisma/enums.js';
import { NormalizeEmail, Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { MeetsPasswordPolicy } from '#common/services/password/meets-password-policy.decorator.js';

/** E.164 phone, e.g. +919876543210 */
export const PHONE_E164 = /^\+[1-9]\d{6,14}$/;

/** Field may be omitted, but when present it must be valid (null rejected). */
const Present = () => ValidateIf((_o, v) => v !== undefined);
/** Empty strings from forms mean "clear". */
const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));

class PersonFieldsDto {
  @ApiPropertyOptional({ example: 'Support Lead', maxLength: 100, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  jobTitle?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional() @EmptyToNull() @IsUUID()
  departmentId?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Teams to add the person to' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  teamIds?: string[];

  @ApiPropertyOptional({ type: [String], description: 'Custom roles to assign (on top of the base role)' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  customRoleIds?: string[];
}

export class InviteUserDto extends PersonFieldsDto {
  @ApiProperty({ example: 'asha@acme.com', maxLength: 254 })
  @NormalizeEmail() @IsEmail() @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ example: 'Asha', maxLength: 60 })
  @IsOptional() @Trim() @IsString() @Length(1, 60)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Kumar', maxLength: 60 })
  @IsOptional() @Trim() @IsString() @Length(1, 60)
  lastName?: string;

  @ApiPropertyOptional({ enum: MembershipRole, default: MembershipRole.MEMBER })
  @IsOptional() @IsEnum(MembershipRole)
  role?: MembershipRole;

  @ApiPropertyOptional({ maxLength: 500, description: 'Personal note included in the invitation email' })
  @IsOptional() @Trim() @IsString() @MaxLength(500)
  message?: string;
}

export class CreateUserDto extends PersonFieldsDto {
  @ApiProperty({ example: 'asha@acme.com', maxLength: 254 })
  @NormalizeEmail() @IsEmail() @MaxLength(254)
  email!: string;

  @ApiProperty({ example: 'Asha', maxLength: 60 })
  @Trim() @IsString() @Length(1, 60)
  firstName!: string;

  @ApiProperty({ example: 'Kumar', maxLength: 60 })
  @Trim() @IsString() @Length(1, 60)
  lastName!: string;

  @ApiPropertyOptional({ example: '+919876543210', nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @Matches(PHONE_E164, { message: 'phone must be in E.164 format, e.g. +919876543210' })
  phone?: string | null;

  @ApiPropertyOptional({ enum: MembershipRole, default: MembershipRole.MEMBER })
  @IsOptional() @IsEnum(MembershipRole)
  role?: MembershipRole;

  @ApiPropertyOptional({
    description: 'Initial password for a NEW account. When omitted the person gets an email link to set their own.',
  })
  @IsOptional() @IsString() @MeetsPasswordPolicy({ emailField: 'email' })
  password?: string;
}

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'Asha', maxLength: 60 })
  @Present() @Trim() @IsString() @Length(1, 60)
  firstName?: string;

  @ApiPropertyOptional({ example: 'Kumar', maxLength: 60 })
  @Present() @Trim() @IsString() @Length(1, 60)
  lastName?: string;

  @ApiPropertyOptional({ example: '+919876543210', nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @Matches(PHONE_E164, { message: 'phone must be in E.164 format, e.g. +919876543210' })
  phone?: string | null;

  @ApiPropertyOptional({ maxLength: 100, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  jobTitle?: string | null;

  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional() @EmptyToNull() @IsUUID()
  departmentId?: string | null;
}

export class ChangeRoleDto {
  @ApiProperty({ enum: MembershipRole })
  @IsEnum(MembershipRole)
  role!: MembershipRole;
}

export class SetCustomRolesDto {
  @ApiProperty({ type: [String], description: 'The complete list of custom roles (replaces the current one)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  roleIds!: string[];
}

export class SetTeamsDto {
  @ApiProperty({ type: [String], description: 'The complete list of teams (replaces the current one)' })
  @IsArray() @ArrayUnique() @ArrayMaxSize(100) @IsUUID('all', { each: true })
  teamIds!: string[];
}

export class BulkUserIdsDto {
  @ApiProperty({ type: [String] })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class ImportUsersDto {
  @ApiPropertyOptional({ description: 'CSV text (alternative to the multipart `file` field)' })
  @IsOptional() @IsString() @MaxLength(1_000_000)
  csv?: string;
}

export const USER_SORT = ['name', 'email', 'role', 'status', 'lastLoginAt', 'createdAt', 'joinedAt'] as const;

export class ListUsersQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: USER_SORT, default: 'name' })
  @IsOptional() @IsIn(USER_SORT)
  declare sort?: (typeof USER_SORT)[number];

  @ApiPropertyOptional({ enum: MemberStatus })
  @IsOptional() @IsEnum(MemberStatus)
  status?: MemberStatus;

  @ApiPropertyOptional({ enum: MembershipRole, description: 'Base (system) role' })
  @IsOptional() @IsEnum(MembershipRole)
  role?: MembershipRole;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ format: 'uuid' })
  @IsOptional() @IsUUID()
  teamId?: string;

  @ApiPropertyOptional({ format: 'uuid', description: 'Custom role id' })
  @IsOptional() @IsUUID()
  customRoleId?: string;
}

/** Export accepts the list filters without pagination. */
export class ExportUsersQueryDto extends ListUsersQueryDto {}

// ── Public invitation endpoints ──────────────────────────────────────────

export class InvitationTokenQueryDto {
  @ApiProperty({ description: 'Token from the invitation link' })
  @IsString() @Length(20, 200)
  token!: string;
}

export class AcceptInvitationDto {
  @ApiProperty({ description: 'Token from the invitation link' })
  @IsString() @Length(20, 200)
  token!: string;
}

export class AcceptInvitationNewAccountDto extends AcceptInvitationDto {
  @ApiProperty({ example: 'Asha Kumar', maxLength: 100 })
  @Trim() @IsString() @Length(1, 100)
  name!: string;

  @ApiProperty({ example: 'Correct-Horse-42' })
  @IsString() @MaxLength(128)
  password!: string;
}
