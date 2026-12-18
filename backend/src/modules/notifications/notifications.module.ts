import { Module } from '@nestjs/common';
import { NotificationRules } from './services/events/notification-rules.js';
import { NotificationService } from './services/notification.service.js';
import { NotificationsController } from './controllers/notifications.controller.js';
import { NotificationsRepository } from './models/repositories/notifications.repository.js';
import { NotificationsService } from './services/notifications.service.js';
import { TwilioMessenger } from './services/providers/twilio-messenger.js';

/**
 * Foundation › Notifications. `NotificationService.notify()` is the API every module uses to reach
 * people (in-app, email, SMS, WhatsApp, push by preference); `NotificationRules` turns Foundation
 * domain events into notifications; the controller serves the header notification center.
 */
@Module({
  controllers: [NotificationsController],
  providers: [NotificationService, NotificationsService, NotificationsRepository, NotificationRules, TwilioMessenger],
  exports: [NotificationService],
})
export class NotificationsModule {}
