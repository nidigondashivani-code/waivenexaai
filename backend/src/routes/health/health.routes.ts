import { Router } from 'express';
import type { HealthController } from '#app/controllers/health/health.controller.js';

/** Mounted at `/health`. */
export function healthRoutes(controller: HealthController): Router {
  const router = Router({ mergeParams: true });
  router.get('/', controller.check);
  router.get('/db', controller.database);
  return router;
}
