import { Module } from '@nestjs/common';
import { WebhookDeliveriesRepository } from './models/repositories/webhook-deliveries.repository.js';
import { WebhookDeliveryService } from './services/webhook-delivery.service.js';
import { WebhookDispatcher, WebhookWorker } from './services/webhook-dispatcher.service.js';
import { WebhooksController } from './controllers/webhooks.controller.js';
import { WebhooksRepository } from './models/repositories/webhooks.repository.js';
import { WebhooksService } from './services/webhooks.service.js';

/**
 * Foundation › Webhooks. Endpoints subscribe to domain events; the dispatcher fans each event out as
 * signed deliveries, the worker retries failures with backoff and disables endpoints that keep failing.
 */
@Module({
  controllers: [WebhooksController],
  providers: [WebhooksService, WebhooksRepository, WebhookDeliveriesRepository, WebhookDeliveryService, WebhookDispatcher, WebhookWorker],
  exports: [WebhooksService, WebhookDeliveryService, WebhookWorker],
})
export class WebhooksModule {}
