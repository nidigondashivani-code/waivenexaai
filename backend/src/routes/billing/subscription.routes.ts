import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { SubscriptionController } from '#app/controllers/billing/subscription.controller.js';
import { ConfirmCheckoutDto, CreateStripeCheckoutDto, CreateSubscriptionDto, VerifySubscriptionDto } from '#app/dto/billing/billing.dto.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';

/** Mounted at `/plans` (public pricing page). */
export function plansRoutes(controller: SubscriptionController, { rateLimit }: RouteGuards): Router {
  const router = Router();
  router.get('/', rateLimit('billing.plans'), controller.plans);
  return router;
}

/** Mounted at `/subscription` (organization owner billing endpoints). */
export function subscriptionRoutes(
  controller: SubscriptionController,
  { rateLimit, authenticate, requirePermissions }: RouteGuards,
): Router {
  // mergeParams: under `/organizations/:organizationId/billing/subscription` the organization comes from the path.
  const router = Router({ mergeParams: true });
  router.get('/current', rateLimit('billing.overview'), authenticate, requirePermissions('billing:read'), controller.current);
  router.post(
    '/create',
    rateLimit('billing.change'),
    authenticate,
    requirePermissions('billing:manage'),
    validateBody(CreateSubscriptionDto),
    controller.create,
  );
  router.post(
    '/upgrade',
    rateLimit('billing.change'),
    authenticate,
    requirePermissions('billing:manage'),
    validateBody(CreateSubscriptionDto),
    controller.upgrade,
  );
  router.post(
    '/verify',
    rateLimit('billing.confirmCheckout'),
    authenticate,
    requirePermissions('billing:manage'),
    validateBody(VerifySubscriptionDto),
    controller.verify,
  );
  router.post(
    '/create-checkout',
    rateLimit('billing.change'),
    authenticate,
    requirePermissions('billing:manage'),
    validateBody(CreateStripeCheckoutDto),
    controller.createCheckout,
  );
  router.post(
    '/confirm-checkout',
    rateLimit('billing.confirmCheckout'),
    authenticate,
    requirePermissions('billing:manage'),
    validateBody(ConfirmCheckoutDto),
    controller.confirmStripeCheckout,
  );
  router.post('/cancel', rateLimit('billing.cancel'), authenticate, requirePermissions('billing:manage'), controller.cancel);
  router.get(
    '/payments',
    rateLimit('billing.payments'),
    authenticate,
    requirePermissions('billing:read'),
    validateQuery(PaginationQueryDto),
    controller.payments,
  );
  return router;
}

/** Mounted at `/webhooks` (public gateway webhook endpoints, verified by HMAC signature). */
export function razorpayWebhookRoutes(controller: SubscriptionController, { rateLimit }: RouteGuards): Router {
  const router = Router();
  router.post('/razorpay', rateLimit('webhooks.razorpay'), controller.webhook);
  router.post('/stripe', rateLimit('webhooks.stripe'), controller.stripeWebhook);
  return router;
}
