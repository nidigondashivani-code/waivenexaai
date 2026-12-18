import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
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
import { Trim } from '#common/controllers/http/transforms.js';
import { SLUG_PATTERN } from '#common/services/slug.js';
import { HEX_COLOR, IsLanguageTag, IsTimeZone } from '#common/services/locale/locale.validators.js';
import { WorkspaceRole, WorkspaceStatus } from '#prisma/generated/prisma/enums.js';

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
  @ApiProperty({ example: 'Marketing', minLength: 2, maxLength: 100 })
  @Trim()
  @IsString()
  @Length(2, 100)
  name!: string;

  @ApiPropertyOptional({ example: 'marketing', description: 'Unique within the organization. Derived from name when omitted.' })
  @IsOptional()
  @Trim()
  @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(500)
  description?: string | null;

  @ApiPropertyOptional({ example: '#2563EB' })
  @IsOptional() @Matches(HEX_COLOR, { message: 'color must be #RRGGBB' })
  color?: string;

  @ApiPropertyOptional({ example: '🚀', maxLength: 32, nullable: true, description: 'Emoji or short icon name' })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(32)
  icon?: string | null;

  @ApiPropertyOptional({ type: [String], description: 'Initial members (active organization members). The creator is always added as ADMIN.' })
  @IsOptional() @IsArray() @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  memberIds?: string[];
}

export class UpdateWorkspaceDto {
  @ApiPropertyOptional({ example: 'Marketing', minLength: 2, maxLength: 100 })
  @Present() @Trim() @IsString() @Length(2, 100)
  name?: string;

  @ApiPropertyOptional({ example: 'marketing' })
  @Present() @Trim() @Matches(SLUG_PATTERN, { message: 'slug must be 3-48 lowercase letters, digits or hyphens' })
  slug?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(500)
  description?: string | null;
}

export class ListWorkspacesQueryDto {
  @ApiPropertyOptional({ enum: WorkspaceStatus })
  @IsOptional() @IsEnum(WorkspaceStatus)
  status?: WorkspaceStatus;

  @ApiPropertyOptional({ description: 'Search name, slug and description' })
  @IsOptional() @Trim() @IsString() @MaxLength(100)
  search?: string;
}

export class AddWorkspaceMembersDto {
  @ApiProperty({ type: [String], description: 'Active organization members to add' })
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @ArrayMaxSize(500) @IsUUID('all', { each: true })
  userIds!: string[];

  @ApiPropertyOptional({ enum: WorkspaceRole, default: WorkspaceRole.MEMBER })
  @IsOptional() @IsEnum(WorkspaceRole)
  role?: WorkspaceRole;
}

export class UpdateWorkspaceMemberDto {
  @ApiProperty({ enum: WorkspaceRole })
  @IsEnum(WorkspaceRole)
  role!: WorkspaceRole;
}

export class UpdateWorkspaceSettingsDto {
  @ApiPropertyOptional({ example: 'Asia/Kolkata', nullable: true, description: 'Overrides the organization time zone; null inherits it' })
  @IsOptional() @EmptyToNull() @IsTimeZone()
  timezone?: string | null;

  @ApiPropertyOptional({ example: 'en', nullable: true, description: 'Overrides the organization default language; null inherits it' })
  @IsOptional() @EmptyToNull() @IsLanguageTag()
  defaultLanguage?: string | null;

  @ApiPropertyOptional({ example: '#2563EB' })
  @Present() @Matches(HEX_COLOR, { message: 'color must be #RRGGBB' })
  color?: string;

  @ApiPropertyOptional({ example: '🚀', nullable: true })
  @IsOptional() @EmptyToNull() @Trim() @IsString() @MaxLength(32)
  icon?: string | null;

  @ApiPropertyOptional()
  @Present() @IsBoolean()
  allowMemberInvites?: boolean;

  @ApiPropertyOptional({
    type: 'object',
    additionalProperties: true,
    example: { defaultView: 'board', 'notifications.digest': true },
    description: 'Merged into the stored preferences; a null value removes the key',
  })
  @Present() @IsObject() @IsPreferences()
  preferences?: Record<string, string | number | boolean | null>;
}

export class WorkspaceResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty() name!: string;
  @ApiProperty() slug!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty({ enum: WorkspaceStatus }) status!: WorkspaceStatus;
  @ApiProperty({ nullable: true, type: Date }) archivedAt!: Date | null;
  @ApiProperty() memberCount!: number;
  @ApiProperty() color!: string;
  @ApiProperty({ nullable: true, type: String }) icon!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true, type: String }) createdById!: string | null;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class WorkspaceListResponseDto {
  @ApiProperty({ type: () => WorkspaceResponseDto, isArray: true }) workspaces!: WorkspaceResponseDto[];
}
