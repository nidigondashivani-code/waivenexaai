import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from './env.validation.js';

export type OAuthProviderName = 'google' | 'microsoft' | 'github';

/** Typed, read-only access to validated configuration. */
@Injectable()
export class AppConfigService {
  constructor(private readonly config: ConfigService<EnvironmentVariables, true>) {}

  get<K extends keyof EnvironmentVariables>(key: K): EnvironmentVariables[K] {
    return this.config.get(key, { infer: true });
  }

  get isProduction(): boolean {
    return this.get('NODE_ENV') === 'production';
  }

  get frontendUrl(): string {
    return this.get('FRONTEND_URL').replace(/\/+$/, '');
  }

  get apiPublicUrl(): string {
    return this.get('API_PUBLIC_URL').replace(/\/+$/, '');
  }

  oauthCredentials(provider: OAuthProviderName): { clientID: string; clientSecret: string } | null {
    const map = {
      google: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
      microsoft: ['MICROSOFT_CLIENT_ID', 'MICROSOFT_CLIENT_SECRET'],
      github: ['GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET'],
    } as const;
    const [idKey, secretKey] = map[provider];
    const clientID = this.get(idKey);
    const clientSecret = this.get(secretKey);
    return clientID && clientSecret ? { clientID, clientSecret } : null;
  }

  enabledOAuthProviders(): OAuthProviderName[] {
    return (['google', 'microsoft', 'github'] as const).filter((p) => this.oauthCredentials(p) !== null);
  }
}
