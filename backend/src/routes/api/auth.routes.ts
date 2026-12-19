import { Router } from 'express';
import type { AuthApiController } from '#app/controllers/api/auth-api.controller.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, validateFields } from '#app/middleware/validate.middleware.js';
import {
  changePasswordRules, emailOnlyRules, loginRules, mfaLoginRules, refreshRules, registerWithOrganizationRules, resetPasswordRules, verifyEmailRules,
} from '#app/validators/auth/auth.validators.js';

/** Mounted at `/api/auth`. Limiter names match /api/v1/auth, so both share one allowance per client. */
export function authApiRoutes(controller: AuthApiController, { authRateLimit, rateLimit, authenticate }: RouteGuards): Router {
  const router = Router();
  router.post('/register', authRateLimit('auth.register'), validateFields(registerWithOrganizationRules), controller.register);
  router.post('/verify-email', authRateLimit('auth.verifyEmail'), validateFields(verifyEmailRules), controller.verifyEmail);
  router.post('/resend-otp', authRateLimit('auth.resendOtp'), validateFields(emailOnlyRules), controller.resendOtp);
  router.post('/login', authRateLimit('auth.login'), validateFields(loginRules), controller.login);
  router.post('/login/mfa', authRateLimit('auth.loginMfa'), validateFields(mfaLoginRules), controller.loginMfa);
  router.post('/refresh', rateLimit('auth.refresh'), validateFields(refreshRules), controller.refresh);
  router.post('/logout', rateLimit('auth.logout'), authenticate, requireUser, controller.logout);
  router.get('/me', rateLimit('auth.me'), authenticate, requireUser, controller.me);
  router.post('/forgot-password', authRateLimit('auth.forgotPassword'), validateFields(emailOnlyRules), controller.forgotPassword);
  router.post('/reset-password', authRateLimit('auth.resetPassword'), validateFields(resetPasswordRules), controller.resetPassword);
  router.post(
    '/change-password',
    authRateLimit('accountSecurity.changePassword'),
    authenticate,
    requireUser,
    validateFields(changePasswordRules),
    controller.changePassword,
  );
  return router;
}
