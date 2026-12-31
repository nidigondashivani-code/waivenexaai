import { plainToInstance, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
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

  // --- database (PostgreSQL / Supabase) ----------------------------------
  /** Runtime connection. Supabase: transaction pooler, port 6543. */
  @IsString() @MinLength(1) @Matches(/^postgres(ql)?:\/\//, { message: 'DATABASE_URL must be a postgresql:// connection string' })
  DATABASE_URL!: string;

  /** Prisma CLI / migrations connection (session pooler or direct host). Falls back to DATABASE_URL. */
  @IsOptional() @Transform(emptyToUndefined) @Matches(/^postgres(ql)?:\/\//, { message: 'DIRECT_URL must be a postgresql:// connection string' })
  DIRECT_URL?: string;

  /** CA certificate used to verify the database server (Supabase: certs/supabase-ca-2021.crt). */
  @IsOptional() @Transform(emptyToUndefined) @IsString()
  DATABASE_SSL_CA?: string;

  @Transform(toInt) @IsInt() @Min(1) @Max(100)
  DATABASE_POOL_MAX = 10;

  @Transform(toInt) @IsInt() @Min(1000) @Max(120_000)
  DATABASE_CONNECT_TIMEOUT_MS = 10_000;

  // --- Supabase project (server-side only — never sent to the browser) ----
  @IsOptional() @Transform(emptyToUndefined) @IsUrl(URL_OPTS)
  SUPABASE_URL?: string;

  @IsOptional() @Transform(emptyToUndefined) @IsString()
  SUPABASE_ANON_KEY?: string;

  @IsOptional() @Transform(emptyToUndefined) @IsString()
  SUPABASE_SERVICE_ROLE_KEY?: string;

  @IsOptional() @Transform(emptyToUndefined) @IsUrl(URL_OPTS)
  SUPABASE_JWKS_URL?: string;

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

  /** bcrypt cost: each step doubles the time one password check takes. */
  @Transform(toInt) @IsInt() @Min(4) @Max(16)
  BCRYPT_ROUNDS = 12;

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
  OTP_TTL_MINUTES = 5;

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
  STORAGE_DRIVER = 'local' as const;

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

  /** Consecutive failed deliveries after which a webhook endpoint is disabled automatically. */
  @Transform(toInt) @IsInt() @Min(1)
  WEBHOOK_DISABLE_AFTER_FAILURES = 15;

  /** "manual" issues invoices to be settled offline; gateway adapters plug in here. */
  @IsIn(['manual', 'stripe', 'razorpay'])
  BILLING_PROVIDER: 'manual' | 'stripe' | 'razorpay' = 'manual';

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  STRIPE_SECRET_KEY?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  STRIPE_WEBHOOK_SECRET?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  STRIPE_PUBLIC_KEY?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  RAZORPAY_KEY_ID?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  RAZORPAY_KEY_SECRET?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  RAZORPAY_WEBHOOK_SECRET?: string;

  /** Days activity, API request and webhook delivery logs are kept. */
  @Transform(toInt) @IsInt() @Min(1)
  LOG_RETENTION_DAYS = 90;

  // ── Voice Platform ──────────────────────────────────────────────────────────

  /**
   * Platform ElevenLabs API key (server side only). Used by every organization that has not stored
   * its own key. Leave empty to require per-organization keys (stored encrypted).
   */
  @IsOptional() @Transform(emptyToUndefined) @IsString() @MinLength(20)
  ELEVENLABS_API_KEY?: string;

  /** Override for data residency / proxies; must be an https ElevenLabs API host. */
  @IsOptional() @Transform(emptyToUndefined) @Matches(/^https:\/\/api(\.[a-z0-9-]+)*\.elevenlabs\.io\/?$/, { message: 'ELEVENLABS_BASE_URL must be an https ElevenLabs API host' })
  ELEVENLABS_BASE_URL?: string;

  /** Provider request timeout (time to response headers). */
  @Transform(toInt) @IsInt() @Min(1000) @Max(120_000)
  VOICE_PROVIDER_TIMEOUT_MS = 30_000;

  /** Retries for retryable provider failures (rate limits, timeouts, 5xx), with exponential backoff. */
  @Transform(toInt) @IsInt() @Min(0) @Max(5)
  VOICE_PROVIDER_MAX_RETRIES = 2;

  /** A stream with no audio for this long is cancelled. */
  @Transform(toInt) @IsInt() @Min(1000) @Max(300_000)
  VOICE_STREAM_IDLE_TIMEOUT_MS = 20_000;

  /** Longest text one text-to-speech request accepts (split into provider-sized chunks). */
  @Transform(toInt) @IsInt() @Min(100) @Max(100_000)
  VOICE_TTS_MAX_CHARS = 20_000;

  /** Seconds the provider voice list is cached (Redis, or memory without REDIS_URL). */
  @Transform(toInt) @IsInt() @Min(0)
  VOICE_LIBRARY_CACHE_TTL_SECONDS = 600;

  /** Synthesis requests (preview, TTS, stream, speech) per THROTTLE_TTL_MS per client. */
  @Transform(toInt) @IsInt() @Min(1)
  VOICE_SYNTHESIS_RATE_LIMIT = 30;

  /** Where generated audio is kept: "none" stores metadata only, "local" also writes the audio under STORAGE_DIR. */
  @IsIn(['none', 'local'])
  VOICE_AUDIO_STORAGE: 'none' | 'local' = 'none';

  /**
   * Development only: answer every ElevenLabs request from the in-process mock (no network, no credits).
   * Any key works and audio is playable silence. Refused when NODE_ENV=production.
   */
  @Transform(toBool) @IsBoolean()
  ELEVENLABS_MOCK = false;

  /**
   * Development only: `npm run db:seed` also adds sample leads and tasks to organizations that have none.
   * Refused when NODE_ENV=production.
   */
  @Transform(toBool) @IsBoolean()
  SEED_DEMO_DATA = false;

  /** Simulated ElevenLabs time to first byte in mock mode, so latency measurements stay realistic. */
  @Transform(toInt) @IsInt() @Min(0) @Max(10_000)
  ELEVENLABS_MOCK_LATENCY_MS = 300;

  // --- LLM for AI agent replies (voice agents' "brain"). Server side only. ---
  /** "ollama" runs Ollama (local or cloud); "openai" uses OpenAI; "none" turns agent replies off (503). */
  @IsIn(['ollama', 'openai', 'none'])
  LLM_PROVIDER: 'ollama' | 'openai' | 'none' = 'ollama';

  @IsOptional() @IsString()
  OLLAMA_API_KEY?: string;

  @Transform(emptyToUndefined) @IsOptional() @IsString()
  OPENAI_API_KEY?: string;

  @IsString() @Matches(/^[a-zA-Z0-9._:/-]{1,100}$/)
  OPENAI_MODEL = 'gpt-4o-mini';

  @Matches(/^https?:\/\/[^\s/]+(:\d+)?(\/[^\s]*)?\/?$/)
  OPENAI_BASE_URL = 'https://api.openai.com/v1';

  /** Only the exact HTTPS Ollama Cloud origin receives credentials. */
  @Matches(/^https?:\/\/[^\s/]+(:\d+)?\/?$/, { message: 'OLLAMA_BASE_URL must be an http(s) origin, e.g. http://localhost:11434' })
  OLLAMA_BASE_URL = 'http://localhost:11434';

  /** Configured model tag. */
  @IsString() @Matches(/^[a-zA-Z0-9._:/-]{1,100}$/)
  OLLAMA_MODEL = 'qwen2.5:7b';

  /** Time for one reply, including loading the model into memory (about 2 min for qwen2.5:7b on a CPU). */
  @Transform(toInt) @IsInt() @Min(1000) @Max(600_000)
  LLM_TIMEOUT_MS = 300_000;

  /** How long Ollama keeps the model loaded after a reply ("30m", "1h", "-1" = always), so replies stay fast. */
  @Matches(/^(-1|0|\d+(ms|s|m|h)?)$/, { message: 'OLLAMA_KEEP_ALIVE must be a duration like 30m, 1h, or -1' })
  OLLAMA_KEEP_ALIVE = '30m';

  /** Agent reply requests per THROTTLE_TTL_MS per client (each one runs the model). */
  @Transform(toInt) @IsInt() @Min(1)
  LLM_RATE_LIMIT = 20;

  // --- Notification channels (Twilio). SMS / WhatsApp are offered only when configured. ---
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  TWILIO_ACCOUNT_SID?: string;
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  TWILIO_AUTH_TOKEN?: string;
  /** E.164 sender number (or a Messaging Service SID "MG…") for SMS. */
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  TWILIO_SMS_FROM?: string;
  /** E.164 WhatsApp-enabled sender number (without the "whatsapp:" prefix). */
  @Transform(emptyToUndefined) @IsOptional() @IsString()
  TWILIO_WHATSAPP_FROM?: string;
}

/** Shorter names accepted for the same settings. The name on the right wins when both are set. */
const ALIASES = { JWT_SECRET: 'JWT_ACCESS_SECRET', JWT_REFRESH_SECRET: 'TOKEN_HASH_SECRET', CLIENT_URL: 'FRONTEND_URL' } as const;

function applyAliases(raw: Record<string, unknown>): Record<string, unknown> {
  const env = { ...raw };
  for (const [alias, name] of Object.entries(ALIASES)) if (!env[name] && env[alias]) env[name] = env[alias];
  return env;
}

export function validateEnv(raw: Record<string, unknown>): EnvironmentVariables {
  const env = plainToInstance(EnvironmentVariables, applyAliases(raw), { exposeDefaultValues: true });
  const errors = validateSync(env, { skipMissingProperties: false, whitelist: false });
  if (errors.length > 0) {
    const details = errors
      .map((e) => `  - ${e.property}: ${Object.values(e.constraints ?? {}).join(', ')}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  if (env.BCRYPT_ROUNDS < 10 && env.NODE_ENV === 'production') {
    throw new Error('Invalid environment configuration:\n  - BCRYPT_ROUNDS: use at least 10 in production.');
  }
  if (env.SEED_DEMO_DATA && env.NODE_ENV === 'production') {
    throw new Error('Invalid environment configuration:\n  - SEED_DEMO_DATA: sample data cannot be seeded in production.');
  }
  if (env.ELEVENLABS_MOCK && env.NODE_ENV === 'production') {
    throw new Error('Invalid environment configuration:\n  - ELEVENLABS_MOCK: the ElevenLabs mock cannot run in production (it fakes speech).');
  }
  return env;
}
