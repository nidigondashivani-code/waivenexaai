import { Router } from 'express';
import type { RouteGuards } from '#app/middleware/index.js';
import { requireUser, validateBody, validateFields } from '#app/middleware/validate.middleware.js';
import type { AuthController } from '#app/controllers/auth/auth.controller.js';
import { PasswordStrengthDto } from '#app/dto/auth/password-strength.dto.js';
import { emailOnlyRules, loginRules, mfaLoginRules, registerRules, resetPasswordRules, verifyEmailRules } from '#app/validators/auth/auth.validators.js';

/** Mounted at `/auth`. */
export function authRoutes(controller: AuthController, { authRateLimit, rateLimit, authenticate }: RouteGuards): Router {
  const router = Router({ mergeParams: true });
  router.post('/register', authRateLimit('auth.register'), validateFields(registerRules), controller.register);
  router.post(['/verify-email', '/verify-otp'], authRateLimit('auth.verifyEmail'), validateFields(verifyEmailRules), controller.verifyEmail);
  router.post('/resend-otp', authRateLimit('auth.resendOtp'), validateFields(emailOnlyRules), controller.resendOtp);
  router.post('/login', authRateLimit('auth.login'), validateFields(loginRules), controller.login);
  router.post('/login/mfa', authRateLimit('auth.loginMfa'), validateFields(mfaLoginRules), controller.loginMfa);
  router.post('/refresh', rateLimit('auth.refresh'), controller.refresh);
  router.post('/logout', rateLimit('auth.logout'), authenticate, requireUser, controller.logout);
  router.get('/me', rateLimit('auth.me'), authenticate, requireUser, controller.me);
  router.post('/forgot-password', authRateLimit('auth.forgotPassword'), validateFields(emailOnlyRules), controller.forgotPassword);
  router.post('/reset-password', authRateLimit('auth.resetPassword'), validateFields(resetPasswordRules), controller.resetPassword);
  router.post('/password-strength', rateLimit('auth.passwordStrength'), validateBody(PasswordStrengthDto), controller.passwordStrength);
  return router;
}
