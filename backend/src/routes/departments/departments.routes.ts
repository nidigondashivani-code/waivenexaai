import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateQuery, validateBody } from '#app/middleware/validate.middleware.js';
import type { DepartmentsController } from '#app/controllers/departments/departments.controller.js';
import { CreateDepartmentDto, ListDepartmentsQueryDto, SetDepartmentMembersDto, UpdateDepartmentDto } from '#app/dto/departments/department.dto.js';

/** Mounted at `/organizations/:organizationId/departments`. */
export function departmentsRoutes(controller: DepartmentsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get(
    '/',
    rateLimit('departments.list'),
    authenticate,
    requirePermissions('department:read'),
    uuidParams('organizationId'),
    validateQuery(ListDepartmentsQueryDto),
    controller.list,
  );
  router.post(
    '/',
    rateLimit('departments.create'),
    authenticate,
    requirePermissions('department:create'),
    uuidParams('organizationId'),
    validateBody(CreateDepartmentDto),
    controller.create,
  );
  router.get(
    '/:departmentId',
    rateLimit('departments.get'),
    authenticate,
    requirePermissions('department:read'),
    uuidParams('organizationId', 'departmentId'),
    controller.get,
  );
  router.patch(
    '/:departmentId',
    rateLimit('departments.update'),
    authenticate,
    requirePermissions('department:update'),
    uuidParams('organizationId', 'departmentId'),
    validateBody(UpdateDepartmentDto),
    controller.update,
  );
  router.put(
    '/:departmentId/members',
    rateLimit('departments.setMembers'),
    authenticate,
    requirePermissions('department:update'),
    uuidParams('organizationId', 'departmentId'),
    validateBody(SetDepartmentMembersDto),
    controller.setMembers,
  );
  router.delete(
    '/:departmentId',
    rateLimit('departments.remove'),
    authenticate,
    requirePermissions('department:delete'),
    uuidParams('organizationId', 'departmentId'),
    controller.remove,
  );
  return router;
}
