import { Module } from '@nestjs/common';
import { WebhookDeliveryService } from './webhook-delivery.service.js';
import { WebhookDispatcher, WebhookWorker } from './webhook-dispatcher.service.js';
import { WebhooksController } from './webhooks.controller.js';
import { WebhooksRepository } from './webhooks.repository.js';
import { WebhooksService } from './webhooks.service.js';

/**
 * Foundation › Webhooks. Endpoints subscribe to domain events; the dispatcher fans each event out as
 * signed deliveries, the worker retries failures with backoff and disables endpoints that keep failing.
 */
@Module({
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhooksRepository, WebhookDeliveryService, WebhookDispatcher, WebhookWorker],
  exports: [WebhooksService, WebhookDeliveryService, WebhookWorker],
})
export class WebhooksModule {}
