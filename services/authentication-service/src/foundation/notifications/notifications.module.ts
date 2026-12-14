import { Module } from '@nestjs/common';
import { NotificationRules } from './notification-rules.js';
import { NotificationService } from './notification.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsRepository } from './notifications.repository.js';
import { NotificationsService } from './notifications.service.js';
import { TwilioMessenger } from './twilio-messenger.js';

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
