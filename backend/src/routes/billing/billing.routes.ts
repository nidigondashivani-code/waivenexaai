import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { BillingController } from '#app/controllers/billing/billing.controller.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import {
  ChangePlanDto,
  ConfirmCheckoutDto,
  CouponCodeDto,
  CreatePaymentMethodDto,
  InvoiceDownloadQueryDto,
  ListInvoicesQueryDto,
  PreviewPlanQueryDto,
  RecordPaymentDto,
  UpdateBillingAccountDto,
} from '#app/dto/billing/billing.dto.js';

/** Mounted at `/organizations/:organizationId/billing`. */
export function billingRoutes(controller: BillingController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/', rateLimit('billing.overview'), authenticate, requirePermissions('billing:read'), uuidParams('organizationId'), controller.overview);
  router.get('/plans', rateLimit('billing.plans'), authenticate, requirePermissions('billing:read'), uuidParams('organizationId'), controller.plans);
  router.get(
    '/plans/preview',
    rateLimit('billing.preview'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    validateQuery(PreviewPlanQueryDto),
    controller.preview,
  );
  router.post(
    '/subscription/change',
    rateLimit('billing.change'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    validateBody(ChangePlanDto),
    controller.change,
  );
  router.post(
    '/checkout/confirm',
    rateLimit('billing.confirmCheckout'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    validateBody(ConfirmCheckoutDto),
    controller.confirmCheckout,
  );
  router.post(
    '/subscription/cancel',
    rateLimit('billing.cancel'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    controller.cancel,
  );
  router.post(
    '/subscription/resume',
    rateLimit('billing.resume'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    controller.resume,
  );
  router.get('/usage', rateLimit('billing.usage'), authenticate, requirePermissions('billing:read'), uuidParams('organizationId'), controller.usage);
  router.get(
    '/account',
    rateLimit('billing.account'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    controller.account,
  );
  router.put(
    '/account',
    rateLimit('billing.updateAccount'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    validateBody(UpdateBillingAccountDto),
    controller.updateAccount,
  );
  router.get(
    '/invoices',
    rateLimit('billing.listInvoices'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    validateQuery(ListInvoicesQueryDto),
    controller.listInvoices,
  );
  router.get(
    '/invoices/:invoiceId',
    rateLimit('billing.getInvoice'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId', 'invoiceId'),
    controller.getInvoice,
  );
  router.get(
    '/invoices/:invoiceId/download',
    rateLimit('billing.download'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId', 'invoiceId'),
    validateQuery(InvoiceDownloadQueryDto),
    controller.download,
  );
  router.post(
    '/invoices/:invoiceId/pay',
    rateLimit('billing.pay'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId', 'invoiceId'),
    validateBody(RecordPaymentDto),
    controller.pay,
  );
  router.get(
    '/payments',
    rateLimit('billing.payments'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    validateQuery(PaginationQueryDto),
    controller.payments,
  );
  router.get(
    '/payment-methods',
    rateLimit('billing.listMethods'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    controller.listMethods,
  );
  router.post(
    '/payment-methods',
    rateLimit('billing.addMethod'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    validateBody(CreatePaymentMethodDto),
    controller.addMethod,
  );
  router.post(
    '/payment-methods/:methodId/default',
    rateLimit('billing.setDefault'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId', 'methodId'),
    controller.setDefault,
  );
  router.delete(
    '/payment-methods/:methodId',
    rateLimit('billing.removeMethod'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId', 'methodId'),
    controller.removeMethod,
  );
  router.post(
    '/coupons/validate',
    rateLimit('billing.validateCoupon'),
    authenticate,
    requirePermissions('billing:read'),
    uuidParams('organizationId'),
    validateBody(CouponCodeDto),
    controller.validateCoupon,
  );
  router.post(
    '/coupons/apply',
    rateLimit('billing.applyCoupon'),
    authenticate,
    requirePermissions('billing:manage'),
    uuidParams('organizationId'),
    validateBody(CouponCodeDto),
    controller.applyCoupon,
  );
  return router;
}
