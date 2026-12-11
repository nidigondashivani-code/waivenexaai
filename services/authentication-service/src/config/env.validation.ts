import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

const toBool = ({ value }: { value: unknown }) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return ['true', '1', 'yes', 'on'].includes(value.toLowerCase());
  return value;
};
const toInt = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const URL_OPTS = { require_tld: false, require_protocol: true } as const;

/** Validated environment. Defaults here are the single source of truth. */
export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @Transform(toInt) @IsInt() @Min(1) @Max(65535)
  PORT = 4000;

  @IsString() @MinLength(1)
  DATABASE_URL!: string;

  @IsUrl(URL_OPTS)
  FRONTEND_URL = 'http://localhost:3000';

  /** Public base URL of this API incl. prefix — used to build OAuth callback URLs. */
  @IsUrl(URL_OPTS)
  API_PUBLIC_URL = 'http://localhost:4000/api/v1';

  @Transform(toBool) @IsBoolean()
  TRUST_PROXY = false;

  // --- tokens -------------------------------------------------------------
  @IsString() @MinLength(32)
  JWT_ACCESS_SECRET!: string;

  @Transform(toInt) @IsInt() @Min(60) @Max(3600)
  JWT_ACCESS_TTL_SECONDS = 900;

  @IsString()
  JWT_ISSUER = 'wavenexa-auth';

  @IsString()
  JWT_AUDIENCE = 'wavenexa-api';

  /** Pepper used to HMAC email OTP codes. */
  @IsString() @MinLength(32)
  TOKEN_HASH_SECRET!: string;

  @Transform(toInt) @IsInt() @Min(1) @Max(365)
  REFRESH_TTL_REMEMBER_DAYS = 30;

  @Transform(toInt) @IsInt() @Min(1) @Max(720)
  REFRESH_TTL_SESSION_HOURS = 24;

  // --- cookies ------------------------------------------------------------
  @IsString()
  REFRESH_COOKIE_NAME = 'wn_refresh';

  @Transform(toBool) @IsBoolean()
  COOKIE_SECURE = true;

  @IsIn(['lax', 'strict', 'none'])
  COOKIE_SAMESITE: 'lax' | 'strict' | 'none' = 'lax';

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  COOKIE_DOMAIN?: string;

  // --- OTP / reset --------------------------------------------------------
  @Transform(toInt) @IsInt() @Min(1)
  OTP_TTL_MINUTES = 10;

  @Transform(toInt) @IsInt() @Min(1)
  OTP_MAX_ATTEMPTS = 5;

  @Transform(toInt) @IsInt() @Min(0)
  OTP_RESEND_COOLDOWN_SECONDS = 60;

  @Transform(toInt) @IsInt() @Min(5)
  PASSWORD_RESET_TTL_MINUTES = 30;

  // --- rate limiting ------------------------------------------------------
  @Transform(toInt) @IsInt() @Min(1000)
  THROTTLE_TTL_MS = 60_000;

  @Transform(toInt) @IsInt() @Min(1)
  THROTTLE_LIMIT = 100;

  /** Limit per THROTTLE_TTL_MS for login / OTP / forgot-password / reset. */
  @Transform(toInt) @IsInt() @Min(1)
  THROTTLE_AUTH_LIMIT = 10;

  // --- OAuth (each provider enabled only when its id + secret are set) ----
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  GOOGLE_CLIENT_ID?: string;
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  GOOGLE_CLIENT_SECRET?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  MICROSOFT_CLIENT_ID?: string;
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  MICROSOFT_CLIENT_SECRET?: string;
  @IsString()
  MICROSOFT_TENANT = 'common';

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  GITHUB_CLIENT_ID?: string;
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  GITHUB_CLIENT_SECRET?: string;

  // --- Foundation platform ------------------------------------------------
  /** redis://… — cache, permission cache and distributed rate limiting. In-memory fallback when unset. */
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  REDIS_URL?: string;

  /**
   * 32-byte key (base64 / base64url / hex) for encrypting secrets at rest: webhook secrets, integration
   * credentials, TOTP secrets, SSO client secrets. Derived from TOKEN_HASH_SECRET when unset (dev only).
   */
  @Transform(emptyToUndefined) @IsOptional() @IsString() @MinLength(32)
  DATA_ENCRYPTION_KEY?: string;

  /** Where uploaded files live. "local" writes under STORAGE_DIR. */
  @IsIn(['local'])
  STORAGE_DRIVER: 'local' = 'local';

  @IsString()
  STORAGE_DIR = './storage';

  @Transform(toInt) @IsInt() @Min(1) @Max(2048)
  STORAGE_MAX_UPLOAD_MB = 100;

  /** "json" for log shippers (default in production), "pretty" for humans. */
  @Transform(emptyToUndefined) @IsOptional() @IsIn(['json', 'pretty'])
  LOG_FORMAT?: 'json' | 'pretty';

  /** Allow webhook URLs on localhost / private networks (never enable in production). */
  @Transform(toBool) @IsBoolean()
  WEBHOOK_ALLOW_PRIVATE_URLS = false;

  /** Poll interval of the webhook retry worker. 0 disables the worker (e.g. API-only replicas). */
  @Transform(toInt) @IsInt() @Min(0)
  WEBHOOK_WORKER_INTERVAL_MS = 5000;

  /** "manual" issues invoices to be settled offline; gateway adapters plug in here. */
  @IsIn(['manual', 'stripe', 'razorpay'])
  BILLING_PROVIDER: 'manual' | 'stripe' | 'razorpay' = 'manual';

  /** Days activity, API request and webhook delivery logs are kept. */
  @Transform(toInt) @IsInt() @Min(1)
  LOG_RETENTION_DAYS = 90;
}

export function validateEnv(raw: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, raw, { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return env;
}
