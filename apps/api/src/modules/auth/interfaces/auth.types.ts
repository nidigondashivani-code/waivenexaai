import type * as Contract from '@wavenexa/shared-types';
import type { User } from '#database/generated/prisma/client.js';

/** Public responses follow the shared contract; dates are serialised on the way out. */
export type PublicUser = Contract.PublicUser<Date>;
export type AuthResponse = Contract.AuthResponse<Date>;
export type MembershipView = Contract.Membership<Date>;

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
