import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { NotificationsController } from '#app/controllers/notifications/notifications.controller.js';
import {
  ListNotificationsQueryDto,
  ReadAllNotificationsDto,
  SendAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from '#app/dto/notifications/notification.dto.js';

/** Mounted at `/organizations/:organizationId/notifications`. */
export function notificationsRoutes(controller: NotificationsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('notifications.list'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId'),
    validateQuery(ListNotificationsQueryDto),
    controller.list,
  );
  router.get(
    '/unread-count',
    rateLimit('notifications.unreadCount'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId'),
    controller.unreadCount,
  );
  router.post(
    '/read-all',
    rateLimit('notifications.readAll'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(ReadAllNotificationsDto),
    controller.readAll,
  );
  router.get(
    '/preferences',
    rateLimit('notifications.preferences'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId'),
    controller.preferences,
  );
  router.put(
    '/preferences',
    rateLimit('notifications.updatePreferences'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(UpdateNotificationPreferencesDto),
    controller.updatePreferences,
  );
  router.post(
    '/announcements',
    rateLimit('notifications.announce'),
    authenticate,
    requirePermissions('notification:manage'),
    requireUser,
    uuidParams('organizationId'),
    validateBody(SendAnnouncementDto),
    controller.announce,
  );
  router.post(
    '/:notificationId/read',
    rateLimit('notifications.read'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId', 'notificationId'),
    controller.read,
  );
  router.post(
    '/:notificationId/unread',
    rateLimit('notifications.unread'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId', 'notificationId'),
    controller.unread,
  );
  router.delete(
    '/:notificationId',
    rateLimit('notifications.remove'),
    authenticate,
    requirePermissions('notification:read'),
    requireUser,
    uuidParams('organizationId', 'notificationId'),
    controller.remove,
  );
  return router;
}
