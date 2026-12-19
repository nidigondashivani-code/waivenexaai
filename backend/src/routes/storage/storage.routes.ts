import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { StorageController } from '#app/controllers/storage/storage.controller.js';
import { DownloadQueryDto, ListFilesQueryDto, UploadFileDto } from '#app/dto/storage/storage.dto.js';

/** Mounted at `/organizations/:organizationId/storage`. */
export function storageRoutes(controller: StorageController, { rateLimit, authenticate, requirePermissions, storageUpload }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/usage', rateLimit('storage.usage'), authenticate, requirePermissions('storage:read'), uuidParams('organizationId'), controller.usage);
  router.get(
    '/files',
    rateLimit('storage.list'),
    authenticate,
    requirePermissions('storage:read'),
    uuidParams('organizationId'),
    validateQuery(ListFilesQueryDto),
    controller.list,
  );
  router.post(
    '/files',
    rateLimit('storage.upload'),
    authenticate,
    requirePermissions('storage:create'),
    uuidParams('organizationId'),
    storageUpload('file'),
    validateBody(UploadFileDto),
    controller.upload,
  );
  router.get(
    '/files/:fileId',
    rateLimit('storage.get'),
    authenticate,
    requirePermissions('storage:read'),
    uuidParams('organizationId', 'fileId'),
    controller.get,
  );
  router.get(
    '/files/:fileId/download',
    rateLimit('storage.download'),
    authenticate,
    requirePermissions('storage:read'),
    uuidParams('organizationId', 'fileId'),
    validateQuery(DownloadQueryDto),
    controller.download,
  );
  router.delete(
    '/files/:fileId',
    rateLimit('storage.remove'),
    authenticate,
    requirePermissions('storage:delete'),
    uuidParams('organizationId', 'fileId'),
    controller.remove,
  );
  return router;
}
