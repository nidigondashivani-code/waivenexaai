/** Request bodies of the auth endpoints. Their rules are in validators/auth/auth.validators.ts. */

export interface RegisterDto {
  name: string;
  organization?: string;
  email: string;
  password: string;
  confirmPassword: string;
  terms: true;
}

/** POST /api/auth/register */
export interface RegisterWithOrganizationDto extends RegisterDto {
  organizationName?: string;
  planKey?: 'free' | 'starter' | 'growth' | 'enterprise';
}

export interface LoginDto {
  email: string;
  password: string;
  rememberMe?: boolean;
}

export interface MfaLoginDto {
  mfaToken: string;
  code?: string;
  recoveryCode?: string;
}

export interface VerifyEmailDto {
  email: string;
  code: string;
}

export interface EmailOnlyDto {
  email: string;
}

export interface RefreshDto {
  refreshToken?: string;
}

export interface ResetPasswordDto {
  token: string;
  password: string;
}

export interface ChangePasswordDto {
  currentPassword?: string;
  newPassword: string;
}
