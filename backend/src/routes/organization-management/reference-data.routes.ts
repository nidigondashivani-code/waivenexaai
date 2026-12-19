import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import type { ReferenceDataController } from '#app/controllers/organization-management/reference-data.controller.js';

/** Mounted at `/reference`. */
export function referenceDataRoutes(controller: ReferenceDataController, { rateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/countries', rateLimit('referenceData.countries'), controller.countries);
  router.get('/timezones', rateLimit('referenceData.timezones'), controller.timezones);
  router.get('/currencies', rateLimit('referenceData.currencies'), controller.currencies);
  router.get('/languages', rateLimit('referenceData.languages'), controller.languages);
  return router;
}
