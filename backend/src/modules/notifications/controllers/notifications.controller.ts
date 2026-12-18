import { Body, Controller, Delete, Get, HttpCode, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '#common/controllers/decorators/current-user.decorator.js';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import {
  ListNotificationsQueryDto,
  ReadAllNotificationsDto,
  SendAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from '../models/dto/notification.dto.js';
import { NotificationsService } from '../services/notifications.service.js';

/**
 * The signed-in member's notification center. Personal data: these routes need a user session or a
 * personal access token (organization API keys get 403 USER_CONTEXT_REQUIRED).
 */
@ApiTags('notifications')
@ApiBearerAuth()
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS / USER_CONTEXT_REQUIRED' })
@Controller('organizations/:organizationId/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @Permissions('notification:read')
  @ApiOperation({ summary: 'My notifications, newest first (filter: unread, category, severity, search)' })
  list(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @Query() query: ListNotificationsQueryDto) {
    return this.notifications.list(organizationId, userId, query);
  }

  @Get('unread-count')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Number of unread notifications (header badge)' })
  unreadCount(@OrgId() organizationId: string, @CurrentUser('id') userId: string) {
    return this.notifications.unreadCount(organizationId, userId);
  }

  @Post('read-all')
  @HttpCode(200)
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Mark every (or every in one category) notification as read' })
  readAll(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @Body() dto: ReadAllNotificationsDto) {
    return this.notifications.readAll(organizationId, userId, dto.category);
  }

  @Get('preferences')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'My channels per category, with channel availability' })
  preferences(@OrgId() organizationId: string, @CurrentUser('id') userId: string) {
    return this.notifications.preferences(organizationId, userId);
  }

  @Put('preferences')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Change my channels per category' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'NOTIFICATION_CHANNEL_UNAVAILABLE' })
  updatePreferences(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @Body() dto: UpdateNotificationPreferencesDto) {
    return this.notifications.updatePreferences(organizationId, userId, dto);
  }

  @Post('announcements')
  @HttpCode(200)
  @Permissions('notification:manage')
  @ApiOperation({ summary: 'Send an announcement to every member (or to some base roles)' })
  announce(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @Body() dto: SendAnnouncementDto) {
    return this.notifications.announce(organizationId, userId, dto);
  }

  @Post(':notificationId/read')
  @HttpCode(200)
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Mark one notification as read' })
  read(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @UuidParam('notificationId') id: string) {
    return this.notifications.markRead(organizationId, userId, id, true);
  }

  @Post(':notificationId/unread')
  @HttpCode(200)
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Mark one notification as unread' })
  unread(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @UuidParam('notificationId') id: string) {
    return this.notifications.markRead(organizationId, userId, id, false);
  }

  @Delete(':notificationId')
  @Permissions('notification:read')
  @ApiOperation({ summary: 'Remove one notification from my notification center' })
  remove(@OrgId() organizationId: string, @CurrentUser('id') userId: string, @UuidParam('notificationId') id: string) {
    return this.notifications.remove(organizationId, userId, id);
  }
}
