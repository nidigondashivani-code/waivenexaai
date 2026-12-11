import type { User } from '../generated/prisma/client.js';

export interface PublicUser {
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
  lastLoginAt: Date | null;
  createdAt: Date;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    avatarUrl: user.avatarUrl ?? null,
    emailVerified: user.emailVerifiedAt != null,
    hasPassword: user.passwordHash != null,
    firstName: user.firstName ?? null,
    lastName: user.lastName ?? null,
    phone: user.phone ?? null,
    mfaEnabled: user.mfaEnabledAt != null,
    lastLoginAt: user.lastLoginAt ?? null,
    createdAt: user.createdAt,
  };
}

/** Body returned by login / verify-email / refresh. */
export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: PublicUser;
  session: { id: string; expiresAt: Date; rememberMe: boolean };
}

/** Internal result: response body plus the raw refresh token destined for the cookie. */
export interface IssuedAuth {
  body: AuthResponse;
  refreshToken: string;
  rememberMe: boolean;
  refreshExpiresAt: Date;
}

export interface JwtPayload {
  sub: string;
  sid: string;
  email: string;
}
