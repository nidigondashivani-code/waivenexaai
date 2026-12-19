declare module 'passport-microsoft' {
  import { Strategy as OAuth2Strategy } from 'passport-oauth2';
  export interface MicrosoftStrategyOptions {
    clientID: string;
    clientSecret: string;
    callbackURL: string;
    scope?: string[];
    tenant?: string;
    store?: unknown;
    [key: string]: unknown;
  }
  export interface MicrosoftProfile {
    id: string;
    displayName?: string;
    emails?: { value?: string }[];
    _json?: { mail?: string; userPrincipalName?: string };
  }
  export class Strategy extends OAuth2Strategy {
    constructor(
      options: MicrosoftStrategyOptions,
      verify: (accessToken: string, refreshToken: string, profile: MicrosoftProfile, done: (err: unknown, user?: unknown) => void) => void,
    );
    name: string;
  }
}
