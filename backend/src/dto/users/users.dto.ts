import { SYSTEM_ROLES } from '#app/constants/rbac.js';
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
import { MemberStatus, MembershipRole } from '#app/prisma/generated/prisma/enums.js';
import { NormalizeEmail, Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { MeetsPasswordPolicy } from '#app/validators/common/meets-password-policy.js';

/** E.164 phone, e.g. +919876543210 */
export const PHONE_E164 = /^\+[1-9]\d{6,14}$/;

/** Field may be omitted, but when present it must be valid (null rejected). */
const Present = () => ValidateIf((_o, v) => v !== undefined);
/** Empty strings from forms mean "clear". */
const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));

class PersonFieldsDto {
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  jobTitle?: string | null;

  @IsOptional() @EmptyToNull() @IsUUID()
  departmentId?: string | null;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  teamIds?: string[];

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  customRoleIds?: string[];
}

export class InviteUserDto extends PersonFieldsDto {
  @NormalizeEmail() @IsEmail() @MaxLength(254)
  email!: string;

  @IsOptional() @Trim() @IsString() @Length(1, 60)
  firstName?: string;

  @IsOptional() @Trim() @IsString() @Length(1, 60)
  lastName?: string;

  @IsOptional() @IsIn(SYSTEM_ROLES)
  role?: MembershipRole;

  @IsOptional() @Trim() @IsString() @MaxLength(500)
  message?: string;
}

export class CreateUserDto extends PersonFieldsDto {
  @NormalizeEmail() @IsEmail() @MaxLength(254)
  email!: string;

  @Trim() @IsString() @Length(1, 60)
  firstName!: string;

  @Trim() @IsString() @Length(1, 60)
  lastName!: string;

  @IsOptional() @EmptyToNull() @Trim() @Matches(PHONE_E164, { message: 'phone must be in E.164 format, e.g. +919876543210' })
  phone?: string | null;

  @IsOptional() @IsIn(SYSTEM_ROLES)
  role?: MembershipRole;

  @IsOptional() @IsString() @MeetsPasswordPolicy({ emailField: 'email' })
  password?: string;
}

export class UpdateUserDto {
  @Present() @Trim() @IsString() @Length(1, 60)
  firstName?: string;

  @Present() @Trim() @IsString() @Length(1, 60)
  lastName?: string;

  @IsOptional() @EmptyToNull() @Trim() @Matches(PHONE_E164, { message: 'phone must be in E.164 format, e.g. +919876543210' })
  phone?: string | null;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(100)
  jobTitle?: string | null;

  @IsOptional() @EmptyToNull() @IsUUID()
  departmentId?: string | null;
}

export class ChangeRoleDto {
  @IsIn(SYSTEM_ROLES)
  role!: MembershipRole;
}

export class SetCustomRolesDto {
  @IsArray() @ArrayUnique() @ArrayMaxSize(50) @IsUUID('all', { each: true })
  roleIds!: string[];
}

export class SetTeamsDto {
  @IsArray() @ArrayUnique() @ArrayMaxSize(100) @IsUUID('all', { each: true })
  teamIds!: string[];
}

export class BulkUserIdsDto {
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(200) @IsUUID('all', { each: true })
  userIds!: string[];
}

export class ImportUsersDto {
  @IsOptional() @IsString() @MaxLength(1_000_000)
  csv?: string;
}

export const USER_SORT = ['name', 'email', 'role', 'status', 'lastLoginAt', 'createdAt', 'joinedAt'] as const;

export class ListUsersQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(USER_SORT)
  declare sort?: (typeof USER_SORT)[number];

  @IsOptional() @IsEnum(MemberStatus)
  status?: MemberStatus;

  @IsOptional() @IsEnum(MembershipRole)
  role?: MembershipRole;

  @IsOptional() @IsUUID()
  departmentId?: string;

  @IsOptional() @IsUUID()
  teamId?: string;

  @IsOptional() @IsUUID()
  customRoleId?: string;
}

/** Export accepts the list filters without pagination. */
export class ExportUsersQueryDto extends ListUsersQueryDto {}

// ── Public invitation endpoints ──────────────────────────────────────────

export class InvitationTokenQueryDto {
  @IsString() @Length(20, 200)
  token!: string;
}

export class AcceptInvitationDto {
  @IsString() @Length(20, 200)
  token!: string;
}

export class AcceptInvitationNewAccountDto extends AcceptInvitationDto {
  @Trim() @IsString() @Length(1, 100)
  name!: string;

  @IsString() @MaxLength(128)
  password!: string;
}
