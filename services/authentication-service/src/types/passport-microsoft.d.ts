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
  export class Strategy extends OAuth2Strategy {
    constructor(
      options: MicrosoftStrategyOptions,
      verify: (accessToken: string, refreshToken: string, profile: any, done: (err: unknown, user?: unknown) => void) => void,
    );
    name: string;
  }
}
