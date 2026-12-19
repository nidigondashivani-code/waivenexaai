import { Router } from 'express';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import swaggerUi from 'swagger-ui-express';

/** The API contract (backend/docs/openapi.json), same location for src/ and dist/. */
const OPENAPI_FILE = fileURLToPath(new URL('../../docs/openapi.json', import.meta.url));

/** Swagger UI at /docs and the OpenAPI document at /docs/json. */
export function docsRoutes(): Router {
  const document = JSON.parse(readFileSync(OPENAPI_FILE, 'utf8')) as object;
  const router = Router();
  router.get('/json', (_req, res) => {
    res.json(document);
  });
  router.use('/', swaggerUi.serve, swaggerUi.setup(document));
  return router;
}
