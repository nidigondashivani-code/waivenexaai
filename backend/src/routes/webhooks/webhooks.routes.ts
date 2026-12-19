import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { WebhooksController } from '#app/controllers/webhooks/webhooks.controller.js';
import { CreateWebhookDto, ListDeliveriesQueryDto, ListWebhooksQueryDto, TestWebhookDto, UpdateWebhookDto } from '#app/dto/webhooks/webhook.dto.js';

/** Mounted at `/organizations/:organizationId/webhooks`. */
export function webhooksRoutes(controller: WebhooksController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('webhooks.list'),
    authenticate,
    requirePermissions('webhook:read'),
    uuidParams('organizationId'),
    validateQuery(ListWebhooksQueryDto),
    controller.list,
  );
  router.get('/events', rateLimit('webhooks.events'), authenticate, requirePermissions('webhook:read'), controller.events);
  router.get(
    '/deliveries',
    rateLimit('webhooks.deliveries'),
    authenticate,
    requirePermissions('webhook:read'),
    uuidParams('organizationId'),
    validateQuery(ListDeliveriesQueryDto),
    controller.deliveries,
  );
  router.get(
    '/deliveries/:deliveryId',
    rateLimit('webhooks.delivery'),
    authenticate,
    requirePermissions('webhook:read'),
    uuidParams('organizationId', 'deliveryId'),
    controller.delivery,
  );
  router.post(
    '/deliveries/:deliveryId/redeliver',
    rateLimit('webhooks.redeliver'),
    authenticate,
    requirePermissions('webhook:update'),
    uuidParams('organizationId', 'deliveryId'),
    controller.redeliver,
  );
  router.post(
    '/',
    rateLimit('webhooks.create'),
    authenticate,
    requirePermissions('webhook:create'),
    uuidParams('organizationId'),
    validateBody(CreateWebhookDto),
    controller.create,
  );
  router.get(
    '/:webhookId',
    rateLimit('webhooks.get'),
    authenticate,
    requirePermissions('webhook:read'),
    uuidParams('organizationId', 'webhookId'),
    controller.get,
  );
  router.get(
    '/:webhookId/deliveries',
    rateLimit('webhooks.endpointDeliveries'),
    authenticate,
    requirePermissions('webhook:read'),
    uuidParams('organizationId', 'webhookId'),
    validateQuery(ListDeliveriesQueryDto),
    controller.endpointDeliveries,
  );
  router.patch(
    '/:webhookId',
    rateLimit('webhooks.update'),
    authenticate,
    requirePermissions('webhook:update'),
    uuidParams('organizationId', 'webhookId'),
    validateBody(UpdateWebhookDto),
    controller.update,
  );
  router.post(
    '/:webhookId/rotate-secret',
    rateLimit('webhooks.rotateSecret'),
    authenticate,
    requirePermissions('webhook:update'),
    uuidParams('organizationId', 'webhookId'),
    controller.rotateSecret,
  );
  router.post(
    '/:webhookId/test',
    rateLimit('webhooks.test'),
    authenticate,
    requirePermissions('webhook:update'),
    uuidParams('organizationId', 'webhookId'),
    validateBody(TestWebhookDto),
    controller.test,
  );
  router.delete(
    '/:webhookId',
    rateLimit('webhooks.remove'),
    authenticate,
    requirePermissions('webhook:delete'),
    uuidParams('organizationId', 'webhookId'),
    controller.remove,
  );
  return router;
}
