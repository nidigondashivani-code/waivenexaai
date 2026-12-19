import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { validateQuery, requireUser, validateBody } from '#app/middleware/validate.middleware.js';
import type { InvitationsController } from '#app/controllers/users/invitations.controller.js';
import { AcceptInvitationDto, AcceptInvitationNewAccountDto, InvitationTokenQueryDto } from '#app/dto/users/users.dto.js';

/** Mounted at `/invitations`. */
export function invitationsRoutes(controller: InvitationsController, { authRateLimit, rateLimit, authenticate }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/preview', authRateLimit('invitations.preview'), validateQuery(InvitationTokenQueryDto), controller.preview);
  router.post('/accept', rateLimit('invitations.accept'), authenticate, requireUser, validateBody(AcceptInvitationDto), controller.accept);
  router.post('/accept-new', authRateLimit('invitations.acceptNew'), validateBody(AcceptInvitationNewAccountDto), controller.acceptNew);
  return router;
}
