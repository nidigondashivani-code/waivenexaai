/**
 * `TDate` is how timestamps are held: ISO strings once the response has been parsed (the default,
 * what clients see), `Date` inside the service before it is serialised.
 */
export interface PublicUser<TDate = string> {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  hasPassword: boolean;
  firstName: string | null;
  lastName: string | null;
  phone: string | null;
  mfaEnabled: boolean;
  lastLoginAt: TDate | null;
  createdAt: TDate;
}

export interface OtpInfo {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
}

export interface RegisterResponse<TDate = string> {
  user: PublicUser<TDate>;
  verificationRequired: true;
  otp: OtpInfo;
}

/** Body returned by login, verify-email and refresh. */
export interface AuthResponse<TDate = string> {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser<TDate>;
  session: { id: string; expiresAt: TDate; rememberMe: boolean };
}

export type Role = 'OWNER' | 'ADMIN' | 'MANAGER' | 'MEMBER' | 'VIEWER';

export interface Membership<TDate = string> {
  id: string;
  role: Role;
  permissions: string[];
  organization: { id: string; name: string; slug: string };
  createdAt: TDate;
}

export interface MeResponse<TDate = string> {
  user: PublicUser<TDate>;
  memberships: Membership<TDate>[];
}
