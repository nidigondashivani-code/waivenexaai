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
import { Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { SYSTEM_ROLES, type Role } from '#app/constants/rbac.js';
import { NOTIFICATION_CATEGORY_KEYS, NOTIFICATION_CHANNELS, NOTIFICATION_SEVERITIES, type Severity } from '#app/constants/notifications/notification-catalog.js';

export class ListNotificationsQueryDto extends PaginationQueryDto {
  @IsOptional() @Transform(({ value }) => value === true || value === 'true' || value === '1') @IsBoolean()
  unread?: boolean;

  @IsOptional() @IsIn(NOTIFICATION_CATEGORY_KEYS)
  category?: string;

  @IsOptional() @IsIn(NOTIFICATION_SEVERITIES)
  severity?: Severity;
}

export class ReadAllNotificationsDto {
  @IsOptional() @IsIn(NOTIFICATION_CATEGORY_KEYS)
  category?: string;
}

export class CategoryPreferenceDto {
  @IsIn(NOTIFICATION_CATEGORY_KEYS)
  key!: string;

  @IsObject()
  channels!: Partial<Record<(typeof NOTIFICATION_CHANNELS)[number], boolean>>;
}

export class UpdateNotificationPreferencesDto {
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => CategoryPreferenceDto)
  categories!: CategoryPreferenceDto[];
}

export class SendAnnouncementDto {
  @Trim() @IsString() @Length(2, 120)
  title!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  body?: string;

  @IsOptional() @IsIn(NOTIFICATION_SEVERITIES)
  severity?: Severity;

  @IsOptional() @Trim() @IsString() @MaxLength(300) @Matches(/^\/(?!\/)[^\s]*$/, { message: 'link must be an in-app path starting with "/"' })
  link?: string;

  @IsOptional() @IsArray() @ArrayUnique() @IsIn(SYSTEM_ROLES, { each: true })
  roles?: Role[];
}
