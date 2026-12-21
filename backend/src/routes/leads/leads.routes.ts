import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { uuidParams, validateBody, validateQuery } from '#app/middleware/validate.middleware.js';
import type { LeadsController } from '#app/controllers/leads/leads.controller.js';
import {
  AssignLeadDto, CloseLeadDto, CreateLeadDto, CreateTaskDto, LeadNoteDto, LeadTimelineQueryDto, ListLeadsQueryDto, ListTasksQueryDto, UpdateLeadDto, UpdateTaskDto,
} from '#app/dto/leads/lead.dto.js';

/** Mounted at `/organizations/:organizationId/leads`. */
export function leadsRoutes(c: LeadsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  const org = uuidParams('organizationId');
  const lead = uuidParams('organizationId', 'leadId');
  router.get('/', rateLimit('leads.list'), authenticate, requirePermissions('lead:read'), org, validateQuery(ListLeadsQueryDto), c.list);
  router.post('/', rateLimit('leads.create'), authenticate, requirePermissions('lead:create'), org, validateBody(CreateLeadDto), c.create);
  router.get('/:leadId', rateLimit('leads.get'), authenticate, requirePermissions('lead:read'), lead, c.get);
  router.patch('/:leadId', rateLimit('leads.update'), authenticate, requirePermissions('lead:update'), lead, validateBody(UpdateLeadDto), c.update);
  router.post('/:leadId/assign', rateLimit('leads.assign'), authenticate, requirePermissions('lead:assign'), lead, validateBody(AssignLeadDto), c.assign);
  router.post('/:leadId/close', rateLimit('leads.close'), authenticate, requirePermissions('lead:update'), lead, validateBody(CloseLeadDto), c.close);
  router.post('/:leadId/notes', rateLimit('leads.addNote'), authenticate, requirePermissions('lead:update'), lead, validateBody(LeadNoteDto), c.addNote);
  router.get('/:leadId/timeline', rateLimit('leads.timeline'), authenticate, requirePermissions('lead:read'), lead, validateQuery(LeadTimelineQueryDto), c.timeline);
  router.get('/:leadId/activity', rateLimit('leads.activity'), authenticate, requirePermissions('lead:read'), lead, validateQuery(LeadTimelineQueryDto), c.timeline);
  router.delete('/:leadId', rateLimit('leads.remove'), authenticate, requirePermissions('lead:delete'), lead, c.remove);
  return router;
}

/** Mounted at `/organizations/:organizationId/tasks`. */
export function tasksRoutes(c: LeadsController, { rateLimit, authenticate, requirePermissions }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  const org = uuidParams('organizationId');
  const task = uuidParams('organizationId', 'taskId');
  router.get('/', rateLimit('tasks.list'), authenticate, requirePermissions('task:read'), org, validateQuery(ListTasksQueryDto), c.listTasks);
  router.post('/', rateLimit('tasks.create'), authenticate, requirePermissions('task:create'), org, validateBody(CreateTaskDto), c.createTask);
  router.get('/:taskId', rateLimit('tasks.get'), authenticate, requirePermissions('task:read'), task, c.getTask);
  router.patch('/:taskId', rateLimit('tasks.update'), authenticate, requirePermissions('task:update'), task, validateBody(UpdateTaskDto), c.updateTask);
  router.post('/:taskId/complete', rateLimit('tasks.complete'), authenticate, requirePermissions('task:update'), task, c.completeTask);
  router.delete('/:taskId', rateLimit('tasks.remove'), authenticate, requirePermissions('task:delete'), task, c.removeTask);
  return router;
}
