import type { OAuthProviderName } from '../../config/app-config.service.js';

export const OAUTH_PROVIDERS: readonly OAuthProviderName[] = ['google', 'microsoft', 'github'];

/** Provider-agnostic profile produced by every strategy's verify callback. */
export interface OAuthProfile {
  provider: OAuthProviderName;
  providerAccountId: string;
  email: string | null;
  /** Only true when the provider asserts the email is verified. */
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
}
