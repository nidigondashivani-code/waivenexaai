import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, validateBody, validateFields } from '#app/middleware/validate.middleware.js';
import type { AccountSecurityController } from '#app/controllers/auth/account-security.controller.js';
import { DisableMfaDto, MfaCodeDto } from '#app/dto/auth/account-security.dto.js';
import { changePasswordRules } from '#app/validators/auth/auth.validators.js';

/** Mounted at `/auth`. */
export function accountSecurityRoutes(controller: AccountSecurityController, { rateLimit, authenticate, authRateLimit }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.get('/security', rateLimit('accountSecurity.overview'), authenticate, requireUser, controller.overview);
  router.post(
    '/password',
    authRateLimit('accountSecurity.changePassword'),
    authenticate,
    requireUser,
    validateFields(changePasswordRules),
    controller.changePassword,
  );
  router.get('/mfa', rateLimit('accountSecurity.mfaStatus'), authenticate, requireUser, controller.mfaStatus);
  router.post('/mfa/setup', rateLimit('accountSecurity.setup'), authenticate, requireUser, controller.setup);
  router.post('/mfa/enable', authRateLimit('accountSecurity.enable'), authenticate, requireUser, validateBody(MfaCodeDto), controller.enable);
  router.post('/mfa/disable', authRateLimit('accountSecurity.disable'), authenticate, requireUser, validateBody(DisableMfaDto), controller.disable);
  router.post(
    '/mfa/recovery-codes',
    authRateLimit('accountSecurity.regenerate'),
    authenticate,
    requireUser,
    validateBody(MfaCodeDto),
    controller.regenerate,
  );
  return router;
}
