import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery } from '#app/middleware/validate.middleware.js';
import type { CreditsController } from '#app/controllers/credits/credits.controller.js';
import { CreditUsageQueryDto, ListCreditTransactionsQueryDto, MyCreditUsageQueryDto } from '#app/dto/credits/credits.dto.js';

/** Mounted at `/organizations/:organizationId/credits`. */
export function creditsRoutes(controller: CreditsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  const org = uuidParams('organizationId');
  router.get('/', rateLimit('credits.wallet'), authenticate, requirePermissions('credits:read'), org, controller.wallet);
  router.get('/plans', rateLimit('credits.plans'), authenticate, requirePermissions('org:read'), org, controller.plans);
  router.get('/transactions', rateLimit('credits.transactions'), authenticate, requirePermissions('credits:read'), org, validateQuery(ListCreditTransactionsQueryDto), controller.transactions);
  router.get('/usage', rateLimit('credits.usage'), authenticate, requirePermissions('credits:read'), org, validateQuery(CreditUsageQueryDto), controller.usage);
  router.post('/deduct', rateLimit('credits.wallet'), authenticate, requirePermissions('org:read'), org, controller.deduct);
  // Personal: every member sees what they used themselves.
  router.get('/me', rateLimit('credits.myUsage'), authenticate, requirePermissions('analytics:read'), org, validateQuery(MyCreditUsageQueryDto), controller.myUsage);
  router.get('/me/transactions', rateLimit('credits.myTransactions'), authenticate, requirePermissions('analytics:read'), org, validateQuery(ListCreditTransactionsQueryDto), controller.myTransactions);
  return router;
}

/** Mounted at `/credits` (resolves active organization from membership/header). */
export function topLevelCreditsRoutes(controller: CreditsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router();
  router.get('/balance', rateLimit('credits.wallet'), authenticate, requirePermissions('org:read'), controller.wallet);
  router.get('/history', rateLimit('credits.transactions'), authenticate, requirePermissions('credits:read'), validateQuery(ListCreditTransactionsQueryDto), controller.transactions);
  router.get('/usage', rateLimit('credits.usage'), authenticate, requirePermissions('credits:read'), validateQuery(CreditUsageQueryDto), controller.usage);
  router.post('/deduct', rateLimit('credits.wallet'), authenticate, requirePermissions('org:read'), controller.deduct);
  return router;
}
