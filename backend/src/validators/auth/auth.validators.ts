import { isEmail } from 'class-validator';
import { checkPasswordPolicy } from '#app/utils/password/password-policy.js';
import { field, isFlag, isText, matches, maxLength, minLength, normalizeEmail, notEmpty, trim } from '../common/rules.js';

const email = () =>
  field('email', { clean: normalizeEmail }, [maxLength(254), 'email must be shorter than or equal to 254 characters'], [isEmail, 'email must be an email']);

const recoveryCode = () =>
  field('recoveryCode', { optional: true, clean: trim }, [matches(/^[a-z2-7]{5}-?[a-z2-7]{5}$/i), 'recoveryCode must look like abcde-fghij'], [isText, 'recoveryCode must be a string']);

const authenticatorCode = () =>
  field('code', { optional: true, clean: trim }, [matches(/^\d{6}$/), 'code must be a 6-digit number'], [isText, 'code must be a string']);

/**
 * Sign-up. Rules and messages match the Create Account form (frontend/src/modules/authentication/utils/
 * password-rules.ts and hooks/use-register-form.ts), so both sides accept and refuse the same input.
 */
export const registerRules = [
  field(
    'name',
    { clean: trim },
    [maxLength(100), 'Full name must be 100 characters or fewer.'],
    [minLength(2), 'Full name must be at least 2 characters.'],
    [notEmpty, 'Full name is required.'],
    [isText, 'Full name is required.'],
  ),
  field('organization', { optional: true, clean: trim }, [maxLength(100), 'organization must be shorter than or equal to 100 characters'], [isText, 'organization must be a string']),
  field(
    'email',
    { clean: normalizeEmail },
    [maxLength(254), 'Please enter a valid email address.'],
    [isEmail, 'Please enter a valid email address.'],
    [notEmpty, 'Email address is required.'],
  ),
  field(
    'password',
    {},
    [matches(/[^\p{L}\p{N}\s]/u), 'Password must contain at least one special character.'],
    [matches(/\p{Nd}/u), 'Password must contain at least one number.'],
    [matches(/\p{Ll}/u), 'Password must contain at least one lowercase letter.'],
    [matches(/\p{Lu}/u), 'Password must contain at least one uppercase letter.'],
    [maxLength(128), 'Password must be 128 characters or fewer.'],
    [minLength(8), 'Password must contain at least 8 characters.'],
    [notEmpty, 'Password is required.'],
    [isText, 'Password is required.'],
  ),
  field('confirmPassword', {}, [notEmpty, 'Please confirm your password.'], [isText, 'Please confirm your password.']),
  field('terms', {}, [(value) => value === true, 'You must accept the Terms and Conditions.']),
];

/** POST /api/auth/register: the organization is created once the email address is verified. */
export const registerWithOrganizationRules = [
  ...registerRules,
  field('planKey', { optional: true }, [(value) => typeof value === 'string' && /^[a-z0-9_-]{2,40}$/.test(value), 'Unknown subscription plan.']),
  field(
    'organizationName',
    { optional: true, clean: trim },
    [(value) => isText(value, {}) && minLength(2)(value, {}) && maxLength(100)(value, {}), 'Organization name must be 2 to 100 characters.'],
  ),
];

export const loginRules = [
  field('email', { clean: normalizeEmail }, [maxLength(254), 'Please enter a valid email address.'], [isEmail, 'Please enter a valid email address.'], [notEmpty, 'Email address is required.']),
  field('password', {}, [maxLength(128), 'password must be shorter than or equal to 128 characters'], [notEmpty, 'Password is required.'], [isText, 'Password is required.']),
  field('rememberMe', { optional: true }, [isFlag, 'rememberMe must be a boolean value']),
];

export const mfaLoginRules = [
  field(
    'mfaToken',
    {},
    [(v) => minLength(20)(v, {}) && maxLength(256)(v, {}), (v) => (isText(v, {}) && (v as string).length > 256 ? 'mfaToken must be shorter than or equal to 256 characters' : 'mfaToken must be longer than or equal to 20 characters')],
    [isText, 'mfaToken must be a string'],
  ),
  authenticatorCode(),
  recoveryCode(),
];

export const verifyEmailRules = [
  field('email', { clean: normalizeEmail }, [isEmail, 'email must be an email']),
  field('code', { clean: trim }, [matches(/^\d{4}$/), 'code must be a 4-digit number'], [isText, 'code must be a string']),
];

export const emailOnlyRules = [email()];

export const refreshRules = [field('refreshToken', { optional: true }, [(v) => minLength(20)(v, {}) && maxLength(256)(v, {}), 'refreshToken is invalid'])];

export const resetPasswordRules = [
  field(
    'token',
    {},
    [(v) => minLength(20)(v, {}) && maxLength(256)(v, {}), (v) => (isText(v, {}) && (v as string).length > 256 ? 'token must be shorter than or equal to 256 characters' : 'token must be longer than or equal to 20 characters')],
    [isText, 'token must be a string'],
  ),
  field('password', {}, [
    (v) => isText(v, {}) && checkPasswordPolicy(v as string, {}).valid,
    (v) => (isText(v, {}) ? checkPasswordPolicy(v as string, {}).errors.join('; ') : 'password must be a string'),
  ], [isText, 'password must be a string']),
];

export const changePasswordRules = [
  field('currentPassword', { optional: true }, [maxLength(128), 'currentPassword must be shorter than or equal to 128 characters'], [isText, 'currentPassword must be a string']),
  field(
    'newPassword',
    {},
    [(v) => minLength(1)(v, {}) && maxLength(128)(v, {}), (v) => (isText(v, {}) && (v as string).length > 128 ? 'newPassword must be shorter than or equal to 128 characters' : 'newPassword must be longer than or equal to 1 characters')],
    [isText, 'newPassword must be a string'],
  ),
];
