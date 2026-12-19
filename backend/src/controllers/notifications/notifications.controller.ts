import { pathParam, currentUser, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import {
  ListNotificationsQueryDto,
  ReadAllNotificationsDto,
  SendAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from '#app/dto/notifications/notification.dto.js';
import { NotificationsService } from '#app/services/notifications/notifications.service.js';

/**
 * The signed-in member's notification center. Personal data: these routes need a user session or a
 * personal access token (organization API keys get 403 USER_CONTEXT_REQUIRED).
 */
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  /** My notifications, newest first (filter: unread, category, severity, search) */
  list = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const query = validatedQuery<ListNotificationsQueryDto>(req);
    return reply(res, 200, await this.notifications.list(organizationId, userId, query));
  };

  /** Number of unread notifications (header badge) */
  unreadCount = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    return reply(res, 200, await this.notifications.unreadCount(organizationId, userId));
  };

  /** Mark every (or every in one category) notification as read */
  readAll = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const dto = validatedBody<ReadAllNotificationsDto>(req);
    return reply(res, 200, await this.notifications.readAll(organizationId, userId, dto.category));
  };

  /** My channels per category, with channel availability */
  preferences = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    return reply(res, 200, await this.notifications.preferences(organizationId, userId));
  };

  /** Change my channels per category */
  updatePreferences = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const dto = validatedBody<UpdateNotificationPreferencesDto>(req);
    return reply(res, 200, await this.notifications.updatePreferences(organizationId, userId, dto));
  };

  /** Send an announcement to every member (or to some base roles) */
  announce = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const dto = validatedBody<SendAnnouncementDto>(req);
    return reply(res, 200, await this.notifications.announce(organizationId, userId, dto));
  };

  /** Mark one notification as read */
  read = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const id = pathParam(req, 'notificationId');
    return reply(res, 200, await this.notifications.markRead(organizationId, userId, id, true));
  };

  /** Mark one notification as unread */
  unread = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const id = pathParam(req, 'notificationId');
    return reply(res, 200, await this.notifications.markRead(organizationId, userId, id, false));
  };

  /** Remove one notification from my notification center */
  remove = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const userId = currentUser(req).id;
    const id = pathParam(req, 'notificationId');
    return reply(res, 200, await this.notifications.remove(organizationId, userId, id));
  };
}
