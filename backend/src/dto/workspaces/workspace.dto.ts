import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateIf,
  registerDecorator,
  type ValidationOptions,
} from 'class-validator';
import { Trim } from '#app/validators/common/transforms.js';
import { SLUG_PATTERN } from '#app/utils/slug.js';
import { HEX_COLOR, IsLanguageTag, IsTimeZone } from '#app/validators/common/locale.validators.js';
import { WorkspaceRole, WorkspaceStatus } from '#app/prisma/generated/prisma/enums.js';

/** Omitted is fine; when present it must be valid (null rejected). */
const Present = () => ValidateIf((_o, v) => v !== undefined);
const EmptyToNull = () => Transform(({ value }) => (typeof value === 'string' && value.trim() === '' ? null : value));

export const PREFERENCE_KEY = /^[a-zA-Z][\w.-]{0,63}$/;
export const MAX_PREFERENCES = 50;

/**
 * Workspace preferences: a flat map of at most 50 keys (letters, digits, `_ . -`) to strings (≤ 500
 * chars), finite numbers, booleans or null (null removes the key on update).
 */
export function IsPreferences(options?: ValidationOptions) {
  return (object: object, propertyName: string) =>
    registerDecorator({
      name: 'isPreferences',
      target: object.constructor,
      propertyName,
      options: { message: `${propertyName} must be a flat object of up to ${MAX_PREFERENCES} string, number, boolean or null values`, ...options },
      validator: {
        validate(value: unknown) {
          if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
          const entries = Object.entries(value as Record<string, unknown>);
          return (
            entries.length <= MAX_PREFERENCES &&
            entries.every(
              ([k, v]) =>
                PREFERENCE_KEY.test(k) &&
                (v === null ||
                  typeof v === 'boolean' ||
                  (typeof v === 'number' && Number.isFinite(v)) ||
                  (typeof v === 'string' && v.length <= 500)),
            )
          );
        },
      },
    });
}

export class CreateWorkspaceDto {
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;

  @IsOptional()
  @Trim()
  @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @IsOptional() @Matches(HEX_COLOR, { message: 'color must be #RRGGBB' })
  color?: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(32)
  icon?: string | null;

  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateWorkspaceDto {
  @Present() @Trim() @IsString() @Length(2, 100)
  name?: string;

  @Present() @Trim() @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export class ListWorkspacesQueryDto {
  @IsOptional() @IsEnum(WorkspaceStatus)
  status?: WorkspaceStatus;

  @IsOptional() @Trim() @IsString() @MaxLength(100)
  search?: string;
}

export class AddWorkspaceMembersDto {
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];

  @IsOptional() @IsEnum(WorkspaceRole)
  role?: WorkspaceRole;
}

export class UpdateWorkspaceMemberDto {
  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole;
}

export class UpdateWorkspaceSettingsDto {
  @IsOptional() @EmptyToNull() @IsTimeZone()
  timezone?: string | null;

  @IsOptional() @EmptyToNull() @IsLanguageTag()
  defaultLanguage?: string | null;

  @Present() @Matches(HEX_COLOR, { message: 'color must be #RRGGBB' })
  color?: string;

  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(32)
  icon?: string | null;

  @Present() @IsBoolean()
  allowMemberInvites?: boolean;

  @Present() @IsObject() @IsPreferences()
  preferences?: Record<string, string | number | boolean | null>;
}
