import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { SYSTEM_ROLES, type Role } from '#common/services/rbac/rbac.js';
import { NOTIFICATION_CATEGORY_KEYS, NOTIFICATION_CHANNELS, NOTIFICATION_SEVERITIES, type Severity } from '../constants/notification-catalog.js';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ description: 'Only unread notifications' })
  @IsOptional() @Transform(({ value }) => value === true || value === 'true' || value === '1') @IsBoolean()
  unread?: boolean;

  @ApiPropertyOptional({ enum: NOTIFICATION_CATEGORY_KEYS })
  @IsOptional() @IsIn(NOTIFICATION_CATEGORY_KEYS)
  category?: string;

  @ApiPropertyOptional({ enum: NOTIFICATION_SEVERITIES })
  @IsOptional() @IsIn(NOTIFICATION_SEVERITIES)
  severity?: Severity;
}

export class ReadAllNotificationsDto {
  @ApiPropertyOptional({ enum: NOTIFICATION_CATEGORY_KEYS, description: 'Only this category' })
  @IsOptional() @IsIn(NOTIFICATION_CATEGORY_KEYS)
  category?: string;
}

export class CategoryPreferenceDto {
  @ApiProperty({ enum: NOTIFICATION_CATEGORY_KEYS })
  @IsIn(NOTIFICATION_CATEGORY_KEYS)
  key!: string;

  @ApiProperty({
    description: 'Channels to change; omitted channels keep their value',
    example: { inApp: true, email: false },
    type: 'object',
    additionalProperties: { type: 'boolean' },
  })
  @IsObject()
  channels!: Partial<Record<(typeof NOTIFICATION_CHANNELS)[number], boolean>>;
}

export class UpdateNotificationPreferencesDto {
  @ApiProperty({ type: [CategoryPreferenceDto] })
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CategoryPreferenceDto)
  categories!: CategoryPreferenceDto[];
}

export class SendAnnouncementDto {
  @ApiProperty({ minLength: 2, maxLength: 120 })
  @Trim() @IsString() @Length(2, 120)
  title!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  body?: string;

  @ApiPropertyOptional({ enum: NOTIFICATION_SEVERITIES, default: 'INFO' })
  @IsOptional() @IsIn(NOTIFICATION_SEVERITIES)
  severity?: Severity;

  @ApiPropertyOptional({ description: 'In-app path starting with "/"', example: '/dashboard/billing' })
  @IsOptional() @Trim() @IsString() @MaxLength(300) @Matches(/^\/(?!\/)[^\s]*$/, { message: 'link must be an in-app path starting with "/"' })
  link?: string;

  @ApiPropertyOptional({ enum: SYSTEM_ROLES, isArray: true, description: 'Only members with these base roles (default: everyone)' })
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(SYSTEM_ROLES, { each: true })
  roles?: Role[];
}
