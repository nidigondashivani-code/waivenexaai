import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uploadFile } from '#app/middleware/upload.middleware.js';
import type { KnowledgeController } from '#app/controllers/knowledge/knowledge.controller.js';
import { UPLOAD_LIMIT_BYTES } from '#app/constants/knowledge/knowledge.constants.js';

/** Mounted at `/knowledge`. */
export function knowledgeRoutes(controller: KnowledgeController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/bases', rateLimit('knowledge.listBases'), authenticate, requirePermissions('knowledge:read'), controller.listBases);
  router.post(
    '/bases',
    rateLimit('knowledge.createBase'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.createBase,
  );
  router.patch(
    '/bases/:id',
    rateLimit('knowledge.updateBase'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.updateBase,
  );
  router.delete(
    '/bases/:id',
    rateLimit('knowledge.deleteBase'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.deleteBase,
  );
  router.get('/collections', rateLimit('knowledge.listCollections'), authenticate, requirePermissions('knowledge:read'), controller.listCollections);
  router.post(
    '/collections',
    rateLimit('knowledge.createCollection'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.createCollection,
  );
  router.patch(
    '/collections/:id',
    rateLimit('knowledge.updateCollection'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.updateCollection,
  );
  router.delete(
    '/collections/:id',
    rateLimit('knowledge.deleteCollection'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.deleteCollection,
  );
  router.get('/documents', rateLimit('knowledge.listDocuments'), authenticate, requirePermissions('knowledge:read'), controller.listDocuments);
  router.get('/documents/:id', rateLimit('knowledge.document'), authenticate, requirePermissions('knowledge:read'), controller.document);
  router.post(
    '/documents',
    rateLimit('knowledge.createDocument'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.createDocument,
  );
  router.patch(
    '/documents/:id',
    rateLimit('knowledge.updateDocument'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.updateDocument,
  );
  router.delete(
    '/documents/:id',
    rateLimit('knowledge.deleteDocument'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.deleteDocument,
  );
  router.get('/documents/:id/audit', rateLimit('knowledge.audit'), authenticate, requirePermissions('knowledge:read'), controller.audit);
  router.post(
    '/documents/:id/revisions/:revision/:action',
    rateLimit('knowledge.revision'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.revision,
  );
  router.post(
    '/upload',
    rateLimit('knowledge.upload'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    uploadFile('file', { limits: { fileSize: UPLOAD_LIMIT_BYTES, files: 1, fields: 10, fieldSize: 4096 } }),
    controller.upload,
  );
  router.post('/crawl', rateLimit('knowledge.crawl'), authenticate, requirePermissions('knowledge:read', 'knowledge:manage'), controller.crawl);
  router.post('/search', rateLimit('knowledge.search'), authenticate, requirePermissions('knowledge:read'), controller.search);
  router.post('/retrieve', rateLimit('knowledge.retrieve'), authenticate, requirePermissions('knowledge:read'), controller.retrieve);
  router.get('/settings', rateLimit('knowledge.settings'), authenticate, requirePermissions('knowledge:read'), controller.settings);
  router.put(
    '/settings',
    rateLimit('knowledge.updateSettings'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:manage'),
    controller.updateSettings,
  );
  router.get('/dashboard', rateLimit('knowledge.dashboard'), authenticate, requirePermissions('knowledge:read'), controller.dashboard);
  router.get(
    '/analytics',
    rateLimit('knowledge.analytics'),
    authenticate,
    requirePermissions('knowledge:read', 'knowledge:analytics'),
    controller.analytics,
  );
  router.get('/models', rateLimit('knowledge.models'), authenticate, requirePermissions('knowledge:read'), controller.models);
  return router;
}
