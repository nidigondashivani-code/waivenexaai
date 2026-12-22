# @wavenexa/api

Authentication & identity backend for GAVOX AI: email/password with OTP verification, JWT access
tokens + rotating refresh cookies, session management, password reset, OAuth (Google / Microsoft /
GitHub), organizations, workspaces and RBAC.

**Stack:** Express 5 (ESM) · Prisma 7 + PostgreSQL (`@prisma/adapter-pg`) · jsonwebtoken · bcrypt ·
express-validator and class-validator · helmet, cors, morgan, multer · OpenAPI (swagger-ui-express) ·
Jest 30 (ts-jest, ESM) · TypeScript 6 strict. Layers and folders: [docs/architecture/mvc.md](../docs/architecture/mvc.md).

- Base URL: `http://localhost:4000/api/v1` (the web app uses this)
- Accounts and organizations in a `{ success, message, data }` format: `http://localhost:4000/api` ([below](#api-envelope-endpoints))
- Swagger UI: `http://localhost:4000/docs` (OpenAPI JSON at `/docs/json`)
- Health: `GET /api/v1/health`

---

## Setup

Requirements: Node >= 22.12 (developed on Node 24), npm workspaces (run installs from the repo root),
and PostgreSQL with pgvector installed. Create the database and grant the application role access before deploying migrations.

```bash
# from the repo root
npm install

cd backend
cp .env.example .env          # then set JWT_ACCESS_SECRET and TOKEN_HASH_SECRET
npm run prisma:generate       # generates src/prisma/generated/prisma (gitignored)
npm run prisma:deploy         # applies backend/prisma/migrations (or `npm run prisma:migrate` while developing)
npm run dev                   # compiles, then restarts on every change, on :4000
```

### Supabase PostgreSQL

Put the connection settings in `.env.local` (gitignored; loaded before `.env` by the API and the Prisma CLI):

| Variable | Used by | Supabase value |
| --- | --- | --- |
| `DATABASE_URL` | the running API (Prisma Client over `pg`) | transaction pooler, `…pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require` |
| `DIRECT_URL` | Prisma CLI: migrate, `db pull`, studio | session pooler `…:5432` (IPv4) or `db.<ref>.supabase.co:5432` (IPv6 only) |
| `DATABASE_SSL_CA` | both | `certs/supabase-ca-2021.crt`: strict TLS verification against Supabase's root CA |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_JWKS_URL` | server only | Project Settings → API. Never sent to the web app |

Prisma 7 no longer reads `url`/`directUrl` from `schema.prisma`: `prisma.config.ts` gives the CLI `DIRECT_URL`
(falling back to `DATABASE_URL`, and refusing a transaction-pooler URL for migrations), and `src/prisma/prisma.service.ts`
gives the API `DATABASE_URL`. URL-encode special characters in the password (`@` → `%40`, `#` → `%23`).

```bash
npm run db:check            # env vars, both connections (with TLS), migration state; changes nothing
npm run db:migrate:status   # Prisma's view of pending migrations
npm run db:migrate:deploy   # apply backend/prisma/migrations (production / CI)
npm run db:migrate:create   # new migration from schema changes, without applying it
npm run db:pull             # print the live database schema (introspection, read-only)
```

`GET /api/v1/health/db` is the readiness probe (503 with an error code when the database is unreachable). In production the API
refuses to start without a database. In development it starts and logs the reason: `DATABASE_UNAVAILABLE`,
`DATABASE_INVALID_CREDENTIALS`, `DATABASE_TIMEOUT`, `DATABASE_TLS_ERROR`, `DATABASE_ENV_MISSING`, and others.

> npm 12 blocks dependency install scripts by default. Prisma does not need them: the CLI and the
> generated client work without them because the driver adapter replaces the query engine.

### Scripts (`backend`)

| Script | What it does |
| --- | --- |
| `npm run dev` | Watch mode (`tsc --watch` + `node --watch`) |
| `npm run build` | `prisma generate`, then `tsc` into `dist/` |
| `npm start` / `npm run start:prod` | `node dist/server.js` (`start:prod` runs `prisma migrate deploy` first) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | All Jest suites (unit + e2e) |
| `npm run test:unit` / `test:e2e` / `test:cov` | Subsets and coverage |
| `npm run prisma:migrate` | `prisma migrate dev` (create or apply migrations against a running DB) |
| `npm run prisma:deploy` | `prisma migrate deploy` |
| `npm run db:seed` | Adds the AI Developer role to organizations that lack it; makes `SUPER_ADMIN_EMAIL` a Super Admin. Safe to repeat |
| `npm run prisma:validate` / `prisma:studio` | Validate schema / open Studio |

Tests do **not** need a database. They use an in-memory Prisma fake (`src/tests/support/fake-prisma.ts`) and a
mocked `MailService`.

---

## Environment variables

They are validated at boot (`src/config/env.validation.ts`). The app refuses to start when a value is invalid.

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `4000` | |
| `API_PUBLIC_URL` | `http://localhost:4000/api/v1` | Used to build OAuth callback URLs |
| `FRONTEND_URL` (or `CLIENT_URL`) | `http://localhost:3000` | CORS origin (credentials enabled), OAuth redirect target, reset links |
| `TRUST_PROXY` | `false` | Set `true` behind a proxy so IPs and rate limits use `X-Forwarded-For` |
| `DATABASE_URL` | **required** | `postgresql://wavenexa:wavenexa@localhost:5432/wavenexa_auth?schema=public` |
| `JWT_ACCESS_SECRET` (or `JWT_SECRET`) | **required** (>= 32 chars) | HS256 signing key |
| `BCRYPT_ROUNDS` | `12` | bcrypt cost; at least 10 in production |
| `JWT_ACCESS_TTL_SECONDS` | `900` | Access-token lifetime (15 min) |
| `JWT_ISSUER` / `JWT_AUDIENCE` | `wavenexa-auth` / `wavenexa-api` | |
| `TOKEN_HASH_SECRET` (or `JWT_REFRESH_SECRET`) | **required** (>= 32 chars) | Pepper for HMAC-hashing OTP codes |
| `REFRESH_TTL_REMEMBER_DAYS` | `30` | Session/refresh lifetime with `rememberMe: true` |
| `REFRESH_TTL_SESSION_HOURS` | `24` | Lifetime without `rememberMe` |
| `REFRESH_COOKIE_NAME` | `wn_refresh` | |
| `COOKIE_SECURE` | `true` | Browsers allow Secure cookies on `http://localhost` |
| `COOKIE_SAMESITE` | `lax` | `lax` \| `strict` \| `none` (`none` forces Secure) |
| `COOKIE_DOMAIN` | *(unset)* | Set it only to share the cookie across subdomains |
| `OTP_TTL_MINUTES` / `OTP_MAX_ATTEMPTS` / `OTP_RESEND_COOLDOWN_SECONDS` | `5` / `5` / `60` | |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | |
| `THROTTLE_TTL_MS` / `THROTTLE_LIMIT` | `60000` / `100` | Global rate limit per IP |
| `THROTTLE_AUTH_LIMIT` | `10` | Per `THROTTLE_TTL_MS` on register, login, verify-email, resend-otp, forgot/reset-password, OAuth start |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | | Google is enabled only when both are set |
| `MICROSOFT_CLIENT_ID` / `MICROSOFT_CLIENT_SECRET` / `MICROSOFT_TENANT` | `MICROSOFT_TENANT=common` | |
| `GITHUB_CLIENT_ID` / `GITHUB_CLIENT_SECRET` | | |

OAuth redirect URI to register with each provider: `${API_PUBLIC_URL}/auth/oauth/<provider>/callback`.

---

## Auth model (read this before building the frontend)

- **Access token:** a JWT returned in the response body (`accessToken`, 15 min). Send it as
  `Authorization: Bearer <token>`. Keep it **in memory only**, not in localStorage.
  Every request also checks that the token's session is still active, so logout, session revoke,
  password reset and reuse detection take effect immediately.
- **Refresh token:** an opaque random value set as an `httpOnly`, `Secure`, `SameSite=Lax` cookie
  (`wn_refresh`) with `Path=/api/v1/auth/refresh`. The browser sends it **only** to the refresh endpoint.
  Call `/auth/refresh` with `credentials: 'include'`. Only a SHA-256 hash is stored in the database.
  - `rememberMe: true` sets a persistent cookie (30 days). Otherwise the browser gets a session cookie (1 day server-side).
  - Each refresh **rotates** the cookie. Presenting an already-rotated token is treated as theft: the
    whole session (token family) is revoked (`REFRESH_TOKEN_REUSED`).
- **App boot / page reload:** call `POST /auth/refresh`. A `200` restores the session. A `401` means the user
  is signed out.
- **Concurrency:** refresh tokens are single-use. Run only one refresh at a time and share the
  in-flight promise across tabs and requests, or the second call will look like reuse.
- **All `fetch` calls** to this API should use `credentials: 'include'`. CORS allows only `FRONTEND_URL`.

### Error shape (every `/api/v1` error)

```json
{
  "statusCode": 401,
  "error": "Unauthorized",
  "message": "Invalid email or password",
  "requestId": "4b1f…",
  "code": "INVALID_CREDENTIALS",
  "details": { }
}
```

- `message` is a `string[]` for DTO validation failures (`code: "VALIDATION_FAILED"`).
- `code` is the machine-readable value to branch on. `details` appears only when there is extra data.
- `requestId` echoes the `x-request-id` response header (you may send your own `x-request-id`).
- Unknown body properties are rejected with 400 (`forbidNonWhitelisted`).

Common codes: `VALIDATION_FAILED`, `RATE_LIMITED`, `UNAUTHENTICATED`, `SESSION_REVOKED`, `EMAIL_TAKEN`,
`INVALID_CREDENTIALS`, `EMAIL_NOT_VERIFIED`, `EMAIL_ALREADY_VERIFIED`, `OTP_INVALID`, `OTP_EXPIRED`,
`OTP_NOT_FOUND`, `OTP_ATTEMPTS_EXCEEDED`, `OTP_RESEND_COOLDOWN`, `REFRESH_TOKEN_MISSING`,
`REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `SESSION_EXPIRED`, `SESSION_NOT_FOUND`,
`RESET_TOKEN_INVALID`, `RESET_TOKEN_EXPIRED`, `WEAK_PASSWORD`, `OAUTH_PROVIDER_DISABLED`,
`ORGANIZATION_REQUIRED`, `ORGANIZATION_INVALID`, `NOT_A_MEMBER`, `INSUFFICIENT_ROLE`,
`INSUFFICIENT_PERMISSIONS`, `SLUG_TAKEN`.

### Shared response objects

```ts
type PublicUser = {
  id: string;               // uuid
  email: string;            // lower-cased
  name: string;
  avatarUrl: string | null;
  emailVerified: boolean;
  hasPassword: boolean;     // false for OAuth-only accounts
  createdAt: string;        // ISO date
};

type AuthResponse = {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;        // seconds (900)
  user: PublicUser;
  session: { id: string; expiresAt: string; rememberMe: boolean };
};
// AuthResponse endpoints also send:  Set-Cookie: wn_refresh=…; Path=/api/v1/auth/refresh; HttpOnly; Secure; SameSite=Lax[; Expires=…]
```

---

## /api envelope endpoints

The same accounts, sessions and organizations as `/api/v1`, with one response format. Both share rate limits.

```jsonc
{ "success": true, "message": "Signed in.", "data": { … }, "token": "<jwt>", "refreshToken": "<opaque>" }
{ "success": false, "message": "Validation failed", "errors": [{ "field": "email", "message": "…" }], "code": "VALIDATION_FAILED", "requestId": "…" }
```

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/api/auth/register` | The form's fields plus optional `organizationName`; emails a 4-digit code |
| POST | `/api/auth/verify-email`, `/api/auth/resend-otp` | Verifying signs in and creates `organizationName` |
| POST | `/api/auth/login`, `/api/auth/login/mfa` | Tokens, user, organization, role, permissions |
| POST | `/api/auth/refresh` | Token from the httpOnly cookie, or `{ refreshToken }` |
| POST | `/api/auth/logout`, `/api/auth/change-password` | Bearer |
| POST | `/api/auth/forgot-password`, `/api/auth/reset-password` | |
| GET | `/api/auth/me` | Bearer |
| POST | `/api/organizations` | Bearer; `409 ORGANIZATION_TAKEN` for a name in use |
| GET, PUT | `/api/organizations/:id` | Members; `org:update` to change |
| GET, PUT | `/api/users/me` | Bearer |

### Roles

Organization roles are OWNER > ADMIN > MEMBER (Employee). **AI Developer** is a custom role
(key `ai-developer`) assigned on top of one of them. **Super Admin** is an account-wide flag
(`users.platformRole`): a platform administrator. It opens the platform API (`/api/v1/platform/*`, below)
and nothing inside an organization the person is not a member of.

---

## Endpoints

All paths are relative to `/api/v1`. **Auth:** `public` = no token needed; `bearer` = access token
required; `cookie` = refresh cookie required.

| Method | Path | Auth | Body | Success response |
| --- | --- | --- | --- | --- |
| POST | `/auth/register` | public (strict rate limit) | `{ name, email, password }` | `201` `RegisterResponse` |
| POST | `/auth/verify-email` | public (strict) | `{ email, code }` | `200` `AuthResponse` + cookie |
| POST | `/auth/resend-otp` | public (strict) | `{ email }` | `200` `{ message, resendAvailableInSeconds, expiresInSeconds }` |
| POST | `/auth/login` | public (strict) | `{ email, password, rememberMe? }` | `200` `AuthResponse` + cookie |
| POST | `/auth/refresh` | cookie | *(none)* | `200` `AuthResponse` + rotated cookie |
| POST | `/auth/logout` | bearer | *(none)* | `200` `{ success: true }` + cleared cookie |
| GET | `/auth/me` | bearer | | `200` `MeResponse` |
| GET | `/auth/sessions` | bearer | | `200` `{ sessions: Session[] }` |
| POST | `/auth/sessions/revoke-others` | bearer | *(none)* | `200` `{ revokedCount: number }` |
| DELETE | `/auth/sessions/:id` | bearer | | `200` `{ success: true, current: boolean }` |
| POST | `/auth/forgot-password` | public (strict) | `{ email }` | `200` `{ message }` (always the same) |
| POST | `/auth/reset-password` | public (strict) | `{ token, password }` | `200` `{ message }` |
| POST | `/auth/password-strength` | public | `{ password, email?, name? }` | `200` `PasswordStrength` |
| GET | `/auth/oauth/providers` | public | | `200` `{ providers: ('google'\|'microsoft'\|'github')[] }` |
| GET | `/auth/oauth/:provider` | public (browser navigation) | | `302` to the provider; `404 OAUTH_PROVIDER_DISABLED` |
| GET | `/auth/oauth/:provider/callback` | public (called by the provider) | | `302` to `${FRONTEND_URL}/auth/callback?…` |
| POST | `/organizations` | bearer | `{ name, slug?, size?, industry? }` | `201` `Organization` |
| GET | `/organizations` | bearer | | `200` `{ organizations: Organization[] }` |
| GET | `/organizations/:organizationId` | bearer + member (`org:read`) | | `200` `Organization` |
| POST | `/organizations/:organizationId/workspaces` | bearer + ADMIN+ (`workspace:create`) | `{ name, slug? }` | `201` `Workspace` |
| GET | `/organizations/:organizationId/workspaces` | bearer + member (`workspace:read`) | | `200` `{ workspaces: Workspace[] }` |
| GET | `/health` | public | | `200` `{ status: 'ok', service, time }` |

### Details

#### `POST /auth/register`
```jsonc
// request
{ "name": "Ada Lovelace", "email": "ada@example.com", "password": "Velvet-Orbit-73!" }
// 201
{
  "user": { "id": "…", "email": "ada@example.com", "name": "Ada Lovelace", "avatarUrl": null,
            "emailVerified": false, "hasPassword": true, "createdAt": "…" },
  "verificationRequired": true,
  "otp": { "expiresInSeconds": 600, "resendAvailableInSeconds": 60 }
}
```
- `name` is 1–100 chars (trimmed). `email` is lower-cased and trimmed before validation.
- `password` must pass the [password policy](#password-policy).
- Errors: `400 VALIDATION_FAILED`, `409 EMAIL_TAKEN`. A 6-digit OTP is emailed; in development it is printed to the server console.

#### `POST /auth/verify-email`
```jsonc
{ "email": "ada@example.com", "code": "123456" }   // -> 200 AuthResponse + Set-Cookie (signed in, rememberMe=false)
```
| Status / code | Meaning | `details` |
| --- | --- | --- |
| `400 OTP_INVALID` | Wrong code | `{ remainingAttempts }` |
| `400 OTP_EXPIRED` | Code expired (10 min) | |
| `400 OTP_NOT_FOUND` | No active code | |
| `400 EMAIL_ALREADY_VERIFIED` | Email already verified | |
| `429 OTP_ATTEMPTS_EXCEEDED` | 5 wrong tries; request a new code | |

#### `POST /auth/resend-otp`
```jsonc
{ "email": "ada@example.com" }
// 200 (same body whether or not the account exists)
{ "message": "If the account exists and is not yet verified, a new verification code has been sent.",
  "resendAvailableInSeconds": 60, "expiresInSeconds": 600 }
// 429 { "code": "OTP_RESEND_COOLDOWN", "details": { "retryAfterSeconds": 42 }, … }
```
A new code replaces the previous one.

#### `POST /auth/login`
```jsonc
{ "email": "ada@example.com", "password": "Velvet-Orbit-73!", "rememberMe": true }  // rememberMe optional, default false
// 200 AuthResponse + Set-Cookie
```
- `401 INVALID_CREDENTIALS`: unknown email, wrong password, or an OAuth-only account.
- `403 EMAIL_NOT_VERIFIED` with `details: { email }`. This is returned **only after the password is correct**. The frontend should send the user to the OTP screen and call `/auth/resend-otp`.

#### `POST /auth/refresh`
No body; the browser sends the cookie (`credentials: 'include'`). Returns `200 AuthResponse` and a **new** cookie.
- `401` with one of `REFRESH_TOKEN_MISSING`, `REFRESH_TOKEN_INVALID`, `REFRESH_TOKEN_REUSED`, `SESSION_REVOKED`, `SESSION_EXPIRED`.
- Every 401 also clears the cookie.

#### `POST /auth/logout`
Bearer token required. Revokes the current session, clears the cookie, and returns `{ "success": true }`.

#### `GET /auth/me`
```jsonc
{
  "user": PublicUser,
  "memberships": [
    { "id": "…", "role": "OWNER",
      "permissions": ["org:read","org:update", "…"],
      "organization": { "id": "…", "name": "Acme Corp", "slug": "acme-corp" },
      "createdAt": "…" }
  ]
}
```

#### Sessions
```jsonc
// GET /auth/sessions -> 200
{ "sessions": [ { "id": "…", "userAgent": "Mozilla/5.0 …", "ip": "203.0.113.7", "rememberMe": true,
                  "createdAt": "…", "lastUsedAt": "…", "expiresAt": "…", "current": true } ] }
// POST /auth/sessions/revoke-others -> 200 { "revokedCount": 2 }
// DELETE /auth/sessions/:id -> 200 { "success": true, "current": false }   (404 SESSION_NOT_FOUND)
```
- `GET /auth/sessions` lists active sessions only, most recently used first.
- `DELETE /auth/sessions/:id` with `current: true` means you revoked your own session. The cookie is cleared; treat it as a logout.

#### `POST /auth/forgot-password`
```jsonc
{ "email": "ada@example.com" }
// 200 { "message": "If an account exists for that email, a password reset link has been sent." }
```
The email links to `${FRONTEND_URL}/reset-password?token=<token>`. The link is single-use and expires in 30 min. Requesting a new link invalidates older ones.

#### `POST /auth/reset-password`
```jsonc
{ "token": "<from ?token=>", "password": "Brand-New-Secret-77!" }
// 200 { "message": "Your password has been reset. Please sign in again." }
```
- Errors:
  - `400 RESET_TOKEN_INVALID`: unknown or already used.
  - `400 RESET_TOKEN_EXPIRED`.
  - `400 VALIDATION_FAILED`: generic password-policy failure.
  - `400 WEAK_PASSWORD`: the password contains the account email (`message` is a `string[]`). The token is not consumed in this case.
- On success, **all sessions are revoked** and the email is marked verified.

#### `POST /auth/password-strength`
```jsonc
// request
{ "password": "Velvet-Orbit-73!", "email": "ada@example.com", "name": "Ada Lovelace" }  // email/name optional
// 200
{
  "score": 3,                                // 0..4
  "label": "strong",                         // very-weak | weak | fair | strong | very-strong
  "valid": true,                             // exactly what register/reset will accept
  "checks": { "minLength": true, "maxLength": true, "lowercase": true, "uppercase": true,
              "digit": true, "symbol": true, "notCommon": true, "notContainsEmail": true },
  "feedback": { "warning": null, "suggestions": ["Add another word or a few more characters…"] },
  "entropyBits": 74.2
}
```
`score` is capped at 2 while `valid` is false, so the meter never shows "strong" for a password the server will reject.
Debounce calls (~250 ms). This endpoint uses the global rate limit (100/min).

#### OAuth
1. Call `GET /auth/oauth/providers` and render buttons only for the providers it returns.
2. Navigate the browser (full page, not fetch) to `/api/v1/auth/oauth/google` (or `microsoft` / `github`).
3. After consent the API sets the refresh cookie and redirects to:
   - Success: `${FRONTEND_URL}/auth/callback?provider=google&status=success`
   - Failure: `${FRONTEND_URL}/auth/callback?provider=google&status=error&error=<CODE>`
     (`OAUTH_FAILED`, `OAUTH_EMAIL_REQUIRED`, `OAUTH_EMAIL_UNVERIFIED`)
4. On `status=success`, call `POST /auth/refresh` to get the access token. **No token is ever placed in the URL.**

Other OAuth behaviour:
- CSRF protection uses a `state` value in a short-lived httpOnly cookie.
- An account is linked by verified email: an existing user with the same email gets an `OAuthAccount` link.
- If that existing user is unverified, their unproven password is discarded. This prevents takeover through pre-registration.
- OAuth sessions are persistent (`rememberMe: true`).

#### `POST /organizations`
```jsonc
// request
{ "name": "Acme Corp", "slug": "acme-corp", "size": "SIZE_11_50", "industry": "Software" }
// 201
{ "id": "…", "name": "Acme Corp", "slug": "acme-corp", "size": "SIZE_11_50", "industry": "Software",
  "role": "OWNER", "permissions": ["org:read", "…"], "createdAt": "…" }
```
- `name` is 2–100 chars.
- `slug` is optional: `^[a-z0-9][a-z0-9-]{1,46}[a-z0-9]$` and globally unique (`409 SLUG_TAKEN`). When omitted it is derived from `name`, with a random suffix if that slug is taken.
- `size` is one of `SIZE_1_10 | SIZE_11_50 | SIZE_51_200 | SIZE_201_1000 | SIZE_1001_PLUS`.
- `industry` is optional, up to 100 chars.
- The caller becomes `OWNER`.

#### `POST /organizations/:organizationId/workspaces`
```jsonc
// request
{ "name": "Marketing", "slug": "marketing" }   // slug optional, unique per organization
// 201
{ "id": "…", "organizationId": "…", "name": "Marketing", "slug": "marketing", "createdById": "…", "createdAt": "…" }
```
Errors: `403 NOT_A_MEMBER`, `403 INSUFFICIENT_ROLE` (needs ADMIN or OWNER), `409 SLUG_TAKEN`.

---

## Organization management

Everything lives under `/api/v1/organizations/:organizationId`. The caller must be a member of that organization.

**Permissions:**

| Action | Required | Who has it |
| --- | --- | --- |
| Reads | `org:read` | Any member |
| Writes | `org:update` | ADMIN or OWNER |
| Deleting the organization | `org:delete` | OWNER only |

Non-members get `403 NOT_A_MEMBER`. Insufficient rights give `403 INSUFFICIENT_PERMISSIONS` or `INSUFFICIENT_ROLE`.

**Updates:**
- `PATCH` endpoints are partial updates: omitted fields are left unchanged.
- To clear a nullable field (logo URL, website, …), send `null` for it.
- Unknown fields are rejected.
- Branding and settings return defaults (with `updatedAt: null`) until they are first changed.

| Module | Method & path | Body | Response |
| --- | --- | --- | --- |
| Organization | `GET /organizations/:id` | | `Organization` |
| | `PATCH /organizations/:id` | `{ name?, slug?, size?, industry?, legalName?, website?, description? }` | `Organization` (409 `SLUG_TAKEN`) |
| | `DELETE /organizations/:id?confirm=<slug>` | | `{ success: true }` (OWNER; 400 `CONFIRMATION_MISMATCH`) |
| Country / Timezone / Currency / Languages | `GET /organizations/:id/localization` | | `Localization` |
| | `PATCH /organizations/:id/localization` | `{ country?, timezone?, currency?, defaultLanguage?, languages? }` | `Localization` (400 `DEFAULT_LANGUAGE_NOT_ENABLED`) |
| Branding | `GET` / `PATCH /organizations/:id/branding` | `{ logoUrl?, logoDarkUrl?, faviconUrl?, primaryColor?, secondaryColor?, accentColor?, fontFamily?, emailFooter? }` | `Branding` |
| Business hours | `GET` / `PUT /organizations/:id/business-hours` | `{ days: BusinessDayInput[7] }` | `{ timezone, days: BusinessDay[7] }` |
| Working days | `GET` / `PUT /organizations/:id/working-days` | `{ workingDays: number[] }` | `{ workingDays: number[] }` |
| Holiday calendar | `GET /organizations/:id/holidays?year=2026` | | `{ holidays: Holiday[] }` |
| | `POST /organizations/:id/holidays` | `{ name, date, recurring?, description? }` | `201 Holiday` (409 `HOLIDAY_EXISTS`) |
| | `PATCH /organizations/:id/holidays/:holidayId` | `{ name?, date?, recurring?, description? }` | `Holiday` (404 `HOLIDAY_NOT_FOUND`) |
| | `DELETE /organizations/:id/holidays/:holidayId` | | `{ success: true }` |
| Organization settings | `GET` / `PATCH /organizations/:id/settings` | `{ dateFormat?, timeFormat?, weekStartsOn?, fiscalYearStartMonth?, allowMemberInvites?, allowedEmailDomains? }` | `Settings` |
| Reference data (public, cached 24 h) | `GET /reference/countries` | | `[{ code: 'IN', name: 'India' }]` |
| | `GET /reference/timezones` | | `[{ code: 'Asia/Kolkata', offset: '+05:30', label: '(UTC+05:30) Asia/Kolkata' }]`, sorted by offset |
| | `GET /reference/currencies` | | `[{ code: 'INR', name: 'Indian Rupee', symbol: '₹' }]` |
| | `GET /reference/languages` | | `[{ code: 'hi', name: 'Hindi', nativeName: 'हिन्दी', rtl: false }]` |

`POST /organizations` (registration) also accepts optional `country`, `timezone`, `currency` and `defaultLanguage`.
If omitted, they default to `null`, `UTC`, `USD` and `en`.

### Shapes

```ts
type Organization = {
  id: string; name: string; slug: string;
  size: 'SIZE_1_10' | 'SIZE_11_50' | 'SIZE_51_200' | 'SIZE_201_1000' | 'SIZE_1001_PLUS' | null;
  industry: string | null; legalName: string | null; website: string | null; description: string | null;
  country: string | null;          // ISO 3166-1 alpha-2, e.g. "IN"
  timezone: string;                // IANA, e.g. "Asia/Kolkata"
  currency: string;                // ISO 4217, e.g. "INR"
  defaultLanguage: string;         // BCP 47; always one of `languages`
  languages: string[];             // enabled languages, 1-20
  role: 'OWNER' | 'ADMIN' | 'MEMBER';   // caller's role
  permissions: string[];           // caller's permissions
  createdAt: string; updatedAt: string;
};

type Localization = {
  country: string | null; countryName: string | null;
  timezone: string; currency: string; defaultLanguage: string; languages: string[];
};

type Branding = {
  organizationId: string;
  logoUrl: string | null; logoDarkUrl: string | null; faviconUrl: string | null;
  primaryColor: string;            // "#RRGGBB", default "#4F46E5"
  secondaryColor: string;          // default "#0EA5E9"
  accentColor: string;             // default "#F59E0B"
  fontFamily: string | null; emailFooter: string | null;
  updatedAt: string | null;        // null = never customised (defaults)
};

type BusinessDayInput = {
  dayOfWeek: 0|1|2|3|4|5|6;        // 0 = Sunday
  isWorkingDay: boolean;
  opensAt?: string | null;         // "HH:mm" 24h; required when isWorkingDay
  closesAt?: string | null;        // must be later than opensAt (no overnight shifts)
};
type BusinessDay = Required<BusinessDayInput> & { dayName: 'Sunday' | 'Monday' | /* … */ 'Saturday' };
// Default schedule: Mon–Fri 09:00–17:00. Times are in the organization's timezone.

type Holiday = {
  id: string; name: string;
  date: string;                    // "YYYY-MM-DD" (impossible dates -> 400 INVALID_DATE)
  recurring: boolean;              // repeats yearly on the same month/day
  description: string | null;
  occursOn: string;                // date within ?year (recurring ones projected; Feb 29 -> Feb 28 in non-leap years)
  createdAt: string; updatedAt: string;
};

type Settings = {
  organizationId: string;
  dateFormat: 'YYYY-MM-DD' | 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'DD.MM.YYYY' | 'DD-MM-YYYY' | 'D MMM YYYY';
  timeFormat: '12h' | '24h';
  weekStartsOn: number;            // 0-6, default 1 (Monday)
  fiscalYearStartMonth: number;    // 1-12
  allowMemberInvites: boolean;
  allowedEmailDomains: string[];   // lower-cased FQDNs; [] = any
  updatedAt: string | null;
};
```

Behaviour notes:
- **Business hours and working days share one table** (one row per weekday), so the two endpoints always agree.
  - `PUT /working-days` keeps each day's existing hours.
  - Days newly marked as working get 09:00–17:00.
- **Holiday listing with `?year=Y`** returns:
  - non-recurring holidays dated in year Y;
  - recurring holidays whose first year is Y or earlier, projected onto Y.
  - Without `year`, every holiday is returned with `occursOn = date`.
- **Validation of codes:**
  - Country, time zone, currency and language codes are checked against the runtime's ICU data, so the API and `/reference/*` always agree.
  - Legacy zone names are accepted and stored under their current name (`Asia/Calcutta` → `Asia/Kolkata`).
  - Language tags are canonicalised (`pt-br` → `pt-BR`).

## Password policy

The policy lives in `src/common/services/password/` and is enforced by the `@MeetsPasswordPolicy({ emailField })`
class-validator decorator. The `scorePassword()` util gives the meter.

- 10–128 characters
- At least one lowercase letter, one uppercase letter, one digit, and one symbol (any non-letter/digit, including a space)
- Must not contain the email local part (or its `.`/`_`/`-`/`+`-separated pieces of 4+ chars)
- Must not be a common password. Matching ignores case, leetspeak (`P@ssw0rd`), surrounding digits and symbols (`password2024!`) and doubling (`passwordpassword`).

## RBAC

System roles: `OWNER (50) > ADMIN "Organization Admin" (40) > MEMBER "Employee" (20)`. MEMBER includes the former viewer read permissions.
The permission catalog and role maps live in `src/common/services/rbac/rbac.ts` (`PERMISSION_CATALOG`; keys are `module:action`).

**Effective permissions** = base role ∪ custom roles (`Role`/`UserRole`) ∪ per-user `ALLOW` − per-user `DENY`.
OWNER can never lose a permission. Results are cached per organization "generation" (`PermissionResolver`);
call `invalidate(orgId)` after changing roles, overrides or memberships. Future modules register their own keys
as custom permissions (`POST /organizations/:id/permissions/custom`, pattern `/^[a-z][a-z0-9-]{1,39}:[a-z][a-z0-9-]{1,39}$/`).

**API keys** (`wnk_…`, sent as `x-api-key` or `Authorization: Bearer wnk_…`): organization keys act with their scopes only;
personal access tokens act with the owner's permissions ∩ scopes. Keys are stored as SHA-256 hashes.

Building blocks for new routes:
- `@Public()`: skip the global `JwtAuthGuard`.
- `@CurrentUser()`: returns `{ id, email, sessionId }` (403 `USER_CONTEXT_REQUIRED` for organization API keys).
- `@Roles('ADMIN')`: minimum role.
- `@Permissions('workspace:create')`: all listed permissions are required.
- `@OrgId()` / `UuidParam('id')` from `src/shared/org-param.ts`.

The organization is resolved from the `:organizationId` (or `:orgId`) route param, or else from the `x-organization-id` header.
The resolved membership (`role`, `permissions`, `principal: 'user' | 'api_key'`) is available as `req.membership`.
Deactivated members, pending invitations, blocked IPs, the IP allowlist and "require 2FA" are enforced by `MembershipResolver`
+ `AccessPolicyService` (codes `MEMBERSHIP_DEACTIVATED`, `INVITATION_PENDING`, `IP_BLOCKED`, `IP_NOT_ALLOWED`, `MFA_REQUIRED`).

## Foundation Platform modules

Every module lives in `src/modules/foundation/<module>/` as controller → service → repository, with class-validator DTOs and Swagger
docs (`/docs`). All routes are under `/api/v1/organizations/:organizationId/…`. Every write is audited (`AuditService`: field-level
old/new values with secrets redacted, user, IP, browser, request id) and publishes a domain event (`DomainEventsService`,
catalog in `src/common/services/events/event-catalog.ts`). Activity logs, webhooks and notifications are fed from those events.

| Module | Path | Highlights |
| --- | --- | --- |
| Users | `users`, `invitations` | create/invite (7-day tokens), accept (`/invite?token=`), roles, custom roles, teams, deactivate, password reset, CSV export/import |
| Workspaces | `workspaces` | CRUD, archive/restore, members, settings |
| Organization | `/`, `locations`, `branding/logo` | profile, branding, hours, holidays, localization, locations |
| Departments / Teams | `departments`, `teams` | head/manager, members |
| Roles / Permissions | `roles`, `permissions` | custom roles, matrix, custom permissions, per-user ALLOW/DENY, escalation guard |
| API keys | `api-keys` | scopes, expiry, regenerate, revoke, daily usage + request log |
| Webhooks | `webhooks` | HMAC-SHA256 signatures, retries with backoff, auto-disable, SSRF guard, delivery log, redeliver |
| Developer | `developer` | OAuth apps, personal access tokens, request logs |
| Integrations | `integrations` | 16-provider catalog, encrypted credentials, generic OAuth2 (PKCE), test/reconnect/disconnect |
| Notifications | `notifications` | in-app center, per-category channel preferences, email/SMS/WhatsApp (Twilio), event rules |
| Storage | `storage` | local driver (S3-ready interface), plan quota, categories, checksums |
| Billing | `billing` | plans in the `subscription_plans` table (defaults in `billing/plans.ts`), free trial, Razorpay subscriptions, subscription, invoices, payments, payment methods, coupons, usage; manual / Stripe / Razorpay |
| Security | `security`, `/auth/mfa`, `/sso` | TOTP 2FA + recovery codes, password policy, sessions, login history, IP rules, domains, OIDC SSO, security score |
| Settings | `settings/ai` | AI defaults stored for future modules (model, temperature, prompt, guardrails…) |
| Activity / Audit | `activity`, `audit` | filters, detail, CSV export |
| Dashboard / Search | `dashboard/overview`, `search` | permission-trimmed widgets; global search across 9 entity types |

Infrastructure: Redis (`REDIS_URL`) backs the cache and the rate limiter, with an in-memory fallback in development.
Secrets at rest (webhook secrets, integration credentials, TOTP seeds, SSO secrets) use AES-256-GCM (`DATA_ENCRYPTION_KEY`, required in production).

## Voice providers (ElevenLabs)

`src/modules/voice-platform/` connects the Voice Platform to speech providers. Calls go only one way:
controllers → services → `VoiceProviderManager` → `VoiceProvider` interface → `ElevenLabsProvider` → ElevenLabs REST API.
Only `src/modules/voice-platform/elevenlabs/` talks to ElevenLabs, and only from the server: the browser never sees a key.

**Development without credits.** `ELEVENLABS_MOCK=true` answers every ElevenLabs request in-process
(`src/modules/voice-platform/services/elevenlabs/elevenlabs.mock.ts`, the same fake the tests use): any key works, voices, cloning and streaming
behave as usual, audio is playable silence about as long as the text, and `ELEVENLABS_MOCK_LATENCY_MS` (default 300)
simulates the time to first byte. Nothing is sent to ElevenLabs. The API refuses to start with it when `NODE_ENV=production`.

**Credentials.** For each organization, the key it saves on its provider (`PUT …/voice/providers/:id/api-key`) is encrypted with
AES-256-GCM, and the API only ever returns `sk_••••last4`. Without one, the platform key `ELEVENLABS_API_KEY` is used. With
neither, the provider is in **demo** mode: speech requests return a simulated result instead of calling the provider.

| Variable | Default | Purpose |
| --- | --- | --- |
| `ELEVENLABS_API_KEY` | empty | Platform key used when an organization has not saved its own |
| `ELEVENLABS_BASE_URL` | `https://api.elevenlabs.io` | Must be an `*.elevenlabs.io` https host (for example the EU residency endpoint) |
| `VOICE_PROVIDER_TIMEOUT_MS` | `30000` | Timeout for each provider request (until headers) |
| `VOICE_PROVIDER_MAX_RETRIES` | `2` | Retries on 429, 5xx, timeouts and network errors, with backoff that honours `Retry-After` |
| `VOICE_STREAM_IDLE_TIMEOUT_MS` | `20000` | A stream that sends no audio for this long is aborted |
| `VOICE_TTS_MAX_CHARS` | `20000` | Longest text accepted (413 above it); longer text is split into chunks of up to 4500 characters, at sentence boundaries |
| `VOICE_LIBRARY_CACHE_TTL_SECONDS` | `600` | How long the provider's voice list stays cached (Redis or memory) |
| `VOICE_SYNTHESIS_RATE_LIMIT` | `30` | Synthesis requests per minute per client |
| `VOICE_AUDIO_STORAGE` | `none` | `local` keeps generated audio (`voice/<org>/generations/<id>.mp3`); `none` keeps metadata only |

Routes are under `/api/v1/organizations/:organizationId/voice/`:

| Area | Routes |
| --- | --- |
| Providers | `GET/POST providers`, `GET providers/status[?live=true]`, `GET providers/health` (live check of every provider), `POST providers/test`, `GET/PATCH/DELETE providers/:id`, `PUT/DELETE providers/:id/api-key`, `POST providers/:id/{test,health,enable,disable,default,sync}` |
| Library | `GET library` or `GET library/search` (search, filters, pagination, `refresh=true`), `GET library/facets`, `POST library/refresh`, `GET library/:voiceId[?live=true]`, `POST library/:voiceId/favorite` |
| Speech | `POST preview`, `POST preview/stream`, `POST text-to-speech` or `POST tts` (MP3), `POST stream` (chunked MP3), `POST speech` (JSON with a data URL) |
| Generations | `GET generations`, `GET generations/:id`, `GET generations/:id/audio`, `GET usage` |
| Clones | `GET clones/capabilities`, `GET/POST clones` (multipart `files`), `GET/PATCH/DELETE clones/:id`, `POST clones/:id/{retry,preview}` (also served under `cloning`) |
| Profiles | `GET/POST profiles`, `POST profiles/test` (hear an unsaved voice and settings), `GET/PUT/PATCH/DELETE profiles/:id`, `POST profiles/:id/{duplicate,default,test}` |
| Agents | `GET agents` (search, status, template, department, profile), `GET agents/:agentId`, `GET/PUT agents/:agentId/voice`, `POST agents/:agentId/voice/{preview,test}`, `POST agents/:agentId/speech[/stream]`, `POST agents/:agentId/respond[/stream]` (see below) |
| Voice AI API | `POST generate` (`{ text, voiceId, language }` → `{ audioUrl, duration, voiceId, … }`), `POST list` (library filters in the body), `POST clone` (same as `POST clones`), `POST settings` (an agent's voice, stability, similarityBoost, style, speed), `GET brain` (language model status) |

Library, profile and agent lists accept `pageSize` up to 500 (other lists stop at 100), so the web app's pickers load
every option in one request.

Every generation is stored in `voice_generations`, with:

- organization, user, agent, provider, voice and profile
- characters, duration, size, latency and retries
- an estimated cost and a SHA-256 of the text (never the text itself)

`GET usage` reports these totals overall and by provider, by voice, by kind and by day. Audio responses carry `X-Voice-*`
headers (provider, voice, characters, latency, generation id). Streams end with an `X-Voice-Status` trailer: `complete`, or
`error:<CODE>`. Provider errors come back as `VOICE_<CODE>` (for example `VOICE_INVALID_CREDENTIALS`, `VOICE_QUOTA_EXCEEDED`,
`VOICE_RATE_LIMITED` or `VOICE_FEATURE_UNAVAILABLE`), with `retryable` and `retryAfterSec` in `details`.

Cloning notes:

- Instant cloning requires a consent confirmation and is checked against the account's plan first.
- Uploaded samples are sent to the provider and not kept.
- Professional cloning returns 501: create it in the ElevenLabs console, then sync the library.

### Voice agents: the agent brain

`POST …/voice/agents/:agentId/respond` runs one conversation turn:

```
user message → VoiceAgentBrainService → LlmService (src/modules/ai-core, Ollama qwen2.5:7b) → reply text → agent voice (ElevenLabs) → audio
```

- **Request:** `{ message, history?, language?, speak? }`. The server keeps no conversation state: send earlier turns,
  oldest first, as `history` (at most 20, `user` / `assistant` only).
- **Response:** `{ reply, language, handoff, llm: { model, latencyMs, promptTokens, completionTokens }, audio }`, where
  `audio` has the same shape as `POST generate`.

The system prompt is built from:

- the agent: name, role, description, business, personality preset and traits, greeting, instructions;
- the organization's AI defaults (settings): tone, system prompt, guardrails, temperature, max tokens, handoff message;
- spoken-reply rules: one to three plain sentences in the reply language (`language`, else the agent's primary language).

**Streaming** (`POST …/respond/stream`, lowest latency) answers with NDJSON events instead of one JSON body:

```
{"type":"text","delta":"Of course, "}                       as the model writes
{"type":"audio","index":0,"text":"Of course, Dr. Rao can see you on Monday.","audioUrl":"data:audio/mpeg;base64,…","duration":2.8,…}
{"type":"audio","index":1,"text":"…"}                       one per sentence, in order
{"type":"done","reply":"…","handoff":false,"llm":{…},"timings":{"firstTextMs":…,"firstAudioMs":…,"totalMs":…}}
```

Each sentence goes to text-to-speech as soon as it is complete, while the model writes the next one (at most three
speech requests in flight), so the first audio arrives after one sentence instead of after the whole reply. Sentences
are cut by `SentenceChunker` (abbreviations, decimals and CJK punctuation are handled; fragments under 20 characters
are joined with the next sentence). If speech fails (for example, no voice yet), one `audio_error` event is sent and the
text keeps streaming. Model failures before the first event are ordinary HTTP errors; later ones end the stream with an
`error` event. Closing the connection cancels the model and the speech requests.

`handoff` is true when the reply ends with the handoff message. If speech fails (for example, the agent has no voice
yet), the reply still comes back, with `audio: null` and `audioError`. Model failures are 503 `LLM_UNREACHABLE`,
503 `LLM_MODEL_NOT_FOUND`, 504 `LLM_TIMEOUT` or 502 `LLM_UPSTREAM`. Logs record the model, latency and token counts, never
message text.

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_PROVIDER` | `ollama` | `ollama`, or `none` to turn agent replies off (503) |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server. Keep it private: Ollama has no authentication |
| `OLLAMA_MODEL` | `qwen2.5:7b` | Installed with `ollama pull qwen2.5:7b` |
| `LLM_TIMEOUT_MS` | `300000` | One reply, including loading the model (measured: about 130 s cold, 7 to 15 s warm for qwen2.5:7b on a CPU) |
| `OLLAMA_KEEP_ALIVE` | `30m` | How long Ollama keeps the model loaded after a reply; `-1` keeps it loaded |
| `LLM_RATE_LIMIT` | `20` | Agent replies per minute per client |

`src/modules/ai-core/services/llm/llm.benchmark.spec.ts` compares models on this path (speed and scripted quality checks). It is skipped unless
`LLM_BENCHMARK=1`; results go to `docs/benchmarks/`.

Install Ollama locally and run `ollama pull qwen2.5:7b`. Another model backend
(Claude, OpenAI, vLLM) means implementing `LlmProvider` (`src/modules/ai-core/services/llm/llm-provider.interface.ts`) and adding it to
`LLM_PROVIDER_FACTORIES` in `llm.service.ts`.

### Voice tables

| Data | Where it lives |
| --- | --- |
| Voices (organization, name, provider voice id such as the ElevenLabs `voice_id`, language, creator, created at) | `voices`: `organizationId`, `name`, `providerVoiceId`, `language`, `createdById` (set for cloned voices), `createdAt` |
| An agent's voice settings (voice, stability, similarity boost, style, speaking speed) | `voice_profiles.settings`, linked from `voice_agents.voiceProfileId` (single source of truth) |
| Read-only, one row per agent with a voice | view `agent_voice_settings`: `id`, `organization_id`, `agent_id`, `profile_id`, `voice_id`, `voice_name`, `provider`, `provider_voice_id`, `language`, `stability`, `similarity_boost`, `style`, `speaking_speed`, `speaker_boost`, `updated_at` |

**Adding a provider** (Azure, Google, Polly, OpenAI, Cartesia, Deepgram, a GAVOX AI engine):

1. Implement `VoiceProvider` (`src/modules/voice-platform/models/interfaces/voice-provider.interface.ts`) and export a `VoiceProviderFactory`.
2. Add it to `BUILT_IN_PROVIDERS` in `src/modules/voice-platform/services/providers/voice-provider.registry.ts`.

Nothing else changes. `voice-provider.registry.spec.ts` shows a complete example.

## CRM, credits, analytics and platform administration

Four modules under `/api/v1` (raw JSON, like the rest of `/api/v1`). The same routes are also served under
`/api` in the `{ success, message, data }` format, e.g. `GET /api/organizations/:id/leads`.

### Leads and tasks

`/organizations/:organizationId/leads` and `/organizations/:organizationId/tasks`.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET, POST | `/leads` | `lead:read`, `lead:create` | Filters: `status`, `priority`, `assignedTo` (user id, `me`, `unassigned`), `search` |
| GET, PATCH, DELETE | `/leads/:leadId` | `lead:read`, `lead:update`, `lead:delete` | PATCH takes the open statuses only |
| POST | `/leads/:leadId/assign` | `lead:assign` | `{ employeeId }`, `null` unassigns |
| POST | `/leads/:leadId/close` | `lead:update` | `{ outcome: "WON" \| "LOST", note? }` |
| POST | `/leads/:leadId/notes` | `lead:update` | `{ note }` |
| GET | `/leads/:leadId/timeline`, `/leads/:leadId/activity` | `lead:read` | The lead's history (`order=asc` or `desc`) |
| GET, POST | `/tasks` | `task:read`, `task:create` | Filters: `status`, `leadId`, `assignedTo` |
| GET, PATCH, DELETE | `/tasks/:taskId` | `task:read`, `task:update`, `task:delete` | |
| POST | `/tasks/:taskId/complete` | `task:update` | |

Statuses: leads `NEW → CONTACTED → QUALIFIED → PROPOSAL`, closed as `WON` or `LOST`; tasks `TODO`, `IN_PROGRESS`, `DONE`.
Owners (and anyone with `lead:assign` / `task:create`) work with the whole organization. Employees see only the
leads and tasks assigned to them or created by them, keep the leads they create, and may change the status of
their own tasks. Every change is written to the lead's history, the audit log and the activity log.

### Credits and plans

Every organization gets a Free subscription and a credit wallet in the transaction that creates it. The plan
catalog is stored in `subscription_plans` (filled from `src/constants/billing/plans.ts`; platform administrators
can change credits and limits). Plan keys are `free`, `starter`, `growth` and `enterprise`, as in billing and the web app.

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/organizations/:id/credits` | `credits:read` | Wallet: allocated, purchased, used, remaining, expired |
| GET | `/organizations/:id/credits/transactions` | `credits:read` | Filters: `feature`, `kind`, `userId`, `from`, `to` |
| GET | `/organizations/:id/credits/usage?range=daily\|weekly\|monthly` | `credits:read` | 30 days, 12 weeks or 12 months, split by feature |
| GET | `/organizations/:id/credits/me`, `/credits/me/transactions` | `analytics:read` | The caller's own usage |
| GET | `/organizations/:id/credits/plans` | `org:read` | Active plans |

- **Wallet:** `remaining = allocated + purchased − used`. At the end of each monthly period unused plan credits
  lapse (added to `expiredCredits`, with an `EXPIRY` transaction), purchased credits carry over, and the plan's
  credits are allocated again. A plan change in billing sets the allocation to the new plan's.
- **Charging:** costs are in `src/constants/billing/credits.ts`. An AI action first calls
  `credits.assertAvailable()` (`402 INSUFFICIENT_CREDITS` when the wallet is empty) and, after it succeeded,
  `credits.charge()`, which writes one `USAGE` transaction (feature, credits, user, organization, time), adds to
  the `ai_credits` usage meter and to the activity log. Charged today: speech generation (1 credit per 500
  characters; library previews are free), agent replies (1) and knowledge searches (1).
- **Not charged yet:** speech-to-text through `/voice/gateway` (that route has no organization context),
  workflow runs and analytics generation. Their costs are defined, so charging them is one `charge()` call.

### Analytics

| Method | Path | Permission | Notes |
| --- | --- | --- | --- |
| GET | `/organizations/:id/analytics/overview?range=` | `analytics:organization` | Employees, leads, tasks, AI requests, voice minutes, credits, usage series, subscription, productivity per employee |
| GET | `/organizations/:id/analytics/me?range=` | `analytics:read` | Only the caller's own leads, tasks, AI requests and credits |

### Platform administrators

`/platform/*` is for GAVOX AI staff: accounts whose `platformRole` is `SUPER_ADMIN` (`SUPER_ADMIN_EMAIL` +
`npm run db:seed`). The role is read from the database on every request; API keys are refused.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/platform/auth/login` | The normal sign-in, for administrators only (others get `INVALID_CREDENTIALS`) |
| GET | `/platform/overview` | Organizations, users, subscriptions by plan, AI usage this month |
| GET | `/platform/organizations`, `/platform/organizations/:id` | Search, `status`, `plan` |
| POST | `/platform/organizations/:id/suspend`, `/reactivate` | Suspension closes the organization to members and API keys (`403 ORGANIZATION_SUSPENDED`) |
| POST | `/platform/organizations/:id/credits` | `{ amount, reason? }`: extra credits that do not lapse |
| GET, PATCH | `/platform/plans`, `/platform/plans/:planKey` | Credits, limits, features, `active` |
| GET | `/platform/audit-logs` | Audit logs of every organization |
| GET, PUT | `/platform/settings` | Free-form platform settings |


## Subscriptions: free trial and Razorpay billing

Every new organization starts on a **2-day free trial** (plan key `free`): 1,000 credits, 50 voice
minutes, 1 voice agent, 1 user and 10 knowledge documents. Starting the trial never calls a payment
gateway. When the trial ends the subscription becomes `EXPIRED` and premium features answer
`402 TRIAL_EXPIRED` ("Your free trial has expired. Upgrade your plan.") until a plan is bought.

**Plans** live in the `subscription_plans` table (price, currency, billing cycle, trial days, credits,
voice minutes, user / agent / document limits, features, Razorpay plan id). `DEFAULT_PLANS` in
`src/constants/billing/plans.ts` is only what an empty database is seeded with; platform
administrators change plans with `PATCH /api/v1/platform/plans/:planKey`. Changing a price clears the
stored Razorpay plan id, so the next checkout creates a new plan at Razorpay.

**Statuses.** The database enum keeps its older names; the API also returns `state` in the customer
wording: `TRIALING` → `TRIAL`, `ACTIVE`, `EXPIRED`, `CANCELED` → `CANCELLED`, `PAUSED`,
`PAST_DUE` → `PAYMENT_FAILED`.

### Setup

```
BILLING_PROVIDER=razorpay
RAZORPAY_KEY_ID=rzp_test_...        # public: sent to the browser for Razorpay Checkout
RAZORPAY_KEY_SECRET=...             # server only
RAZORPAY_WEBHOOK_SECRET=...         # server only: the secret typed into the Razorpay webhook form
```

In the Razorpay dashboard add a webhook to `https://<api host>/api/webhooks/razorpay` with the same
secret and these events: `subscription.authenticated`, `subscription.activated`,
`subscription.charged`, `subscription.pending`, `subscription.halted`, `subscription.paused`,
`subscription.resumed`, `subscription.cancelled`, `subscription.completed`, `payment.failed`.

### Flow

1. `POST /api/subscription/create` `{ planKey, billingCycle? }` (owner). The server finds or creates
   the plan at Razorpay, creates a Razorpay subscription and returns
   `{ status: "checkout_required", checkout: { keyId, subscriptionId, amount, currency, ... } }`.
2. The browser opens Razorpay Checkout with `key: keyId` and `subscription_id: subscriptionId`.
3. On success the browser posts `razorpay_payment_id`, `razorpay_subscription_id` and
   `razorpay_signature` to `POST /api/subscription/verify`. The server checks the signature with the
   key secret, reads the subscription from Razorpay and activates the plan.
4. Razorpay also calls the webhook. `subscription.charged` activates or renews the plan for the period
   Razorpay reports, records a paid invoice and a payment, and allocates the plan's credits. Either
   step 3 or step 4 is enough, and applying both changes nothing twice.

Cancelling (`POST /api/subscription/cancel`) stops renewal at Razorpay at the end of the paid period;
the plan then expires. An upgrade is a new checkout: when its first payment is verified the previous
Razorpay subscription is cancelled. There is no proration with Razorpay subscriptions.

### Endpoints

All paths exist under `/api` (answers wrapped in `{ success, message, data }`) and `/api/v1` (raw).
The organization comes from the `x-organization-id` header, or use the
`/organizations/:organizationId/billing/subscription/...` form.

| Method and path | Who | What |
|---|---|---|
| `GET /plans` | anyone | Active plans from the database |
| `GET /subscription/current` | `billing:read` | Plan, state, trial days left, next billing date, credits, gateway key id |
| `POST /subscription/create` | `billing:manage` (owner) | Start a checkout for a paid plan |
| `POST /subscription/verify` | `billing:manage` | Confirm a Razorpay Checkout payment |
| `POST /subscription/upgrade` | `billing:manage` | Same as create, for an existing paid plan |
| `POST /subscription/cancel` | `billing:manage` | Stop renewal |
| `GET /subscription/payments` | `billing:read` | Payment transactions (gateway audit trail) |
| `GET /credits/balance` | `org:read` (every member) | Credit wallet |
| `GET /credits/history`, `/credits/usage?range=daily\|weekly\|monthly` | `credits:read` | Transactions, usage over time |
| `POST /webhooks/razorpay` | Razorpay (signature) | Subscription and payment events |

Employees have neither `billing:read` nor `credits:read`: they see the credit balance only.

### Security

- A plan is activated only from a verified source: a checkout signature (HMAC-SHA256 of
  `payment_id|subscription_id` with the key secret) or a webhook whose body matches
  `X-Razorpay-Signature` (HMAC-SHA256 of the raw body with the webhook secret).
- A webhook is applied to the organization that opened that subscription on this server
  (`payment_transactions` row `checkout.created`); nothing in the payload can redirect it. Events
  for unknown subscriptions are acknowledged and ignored.
- Each delivery is applied once (`payment_transactions.eventId` is unique).
- Every checkout, charge, failure and state change is written to `payment_transactions` and to the
  audit log.

### Trial expiry

`TrialExpiryWorker` runs hourly (and shortly after start-up) and marks finished trials and cancelled
plans past their end `EXPIRED`. Access does not depend on it: every check compares the end date, so
a trial stops at the exact time. It uses an interval timer like the other workers, not node-cron.

### Limits and credits

`PlanAccessService.assertCanAdd` refuses a new user, voice agent or knowledge document beyond the
plan's maximum (`402 USER_LIMIT_REACHED`, `AGENT_LIMIT_REACHED`, `DOCUMENT_LIMIT_REACHED`).
`CreditService.assertAvailable` runs before every AI action (`402 INSUFFICIENT_CREDITS`,
"Insufficient credits. Please upgrade your plan.") and `charge` records the usage afterwards.

### Tests

```
npm test -- src/tests/e2e/subscription-razorpay src/tests/e2e/subscription-lifecycle src/tests/e2e/billing
```

They run against the in-memory database with Razorpay's HTTP API mocked; no keys are needed.

## Project layout

```
./prisma/schema.prisma      data model (backend) (User, OAuthAccount, Session, RefreshToken, EmailVerificationToken,
                                OrganizationBranding, OrganizationBusinessHour, Holiday, OrganizationSettings,
                                PasswordResetToken, Organization, Workspace, Membership)
./prisma/migrations/        SQL migrations (backend)
prisma.config.ts                Prisma 7 config (loads .env)
src/main.ts, app.module.ts, app.setup.ts   bootstrap; app.setup is shared with the e2e test
src/config/                     validated env + typed AppConfigService
src/prisma/                     PrismaService (pg driver adapter), unit of work, generated client
src/database/                   database connection config (URLs, TLS)
src/shared/services/mail/                       MailService (abstract) + ConsoleMailService (dev)
src/common/                     decorators, guards (JWT/Roles/Permissions), exception filter,
                                request-id middleware, crypto, password policy/strength, RBAC map
src/modules/auth/                       auth/session/OTP/reset services, controllers, JWT strategy, DTOs
src/modules/auth/oauth/                 OAuth strategies (conditional), cookie state store, guard, service, controller
src/modules/organization/organizations/, src/modules/organization/workspaces/
src/modules/foundation/                 Foundation Platform modules (see the table above) + core (audit, activity, usage, API-key auth)
src/modules/organization/management/    profile, localization, branding, business hours/working days, holidays, settings, reference data
src/common/services/locale/              ICU-backed country/timezone/currency/language lists + validators
test/                           e2e test + in-memory Prisma fake, mail mock, harness
```

## Security notes and next steps

Implemented:
- Passwords are hashed with scrypt (N=2^15).
- Refresh and reset tokens are stored as SHA-256 hashes. OTPs are stored as HMAC-SHA256 with a server pepper.
- Login timing does not depend on whether the email exists.
- OTP attempts are counted atomically before comparison.
- Refresh-token claims are atomic (`updateMany … rotatedAt: null`).

Not implemented yet:
- A real mail provider: implement `MailService` and bind it in `MailModule`.
- Account lockout beyond rate limiting.
- A refresh "grace window" for multi-tab races: the frontend should serialise refreshes instead.

### Subscription lock, plan management and guards

- **Lock after expiry.** When a trial or plan has ended (or is paused), every route guarded by a premium permission (`ai`, `voice`, `knowledge`, `lead`, `task`, `analytics`, `integration`, `webhook`) answers `402 SUBSCRIPTION_REQUIRED` — "This feature requires an active subscription. Please upgrade your plan." — with `details: { state, reason }`. Profile, organization, billing, plans, payment history, credits (read-only) and notifications stay reachable. No data is deleted; access returns as soon as a plan is active. The check lives in `requirePermissions`, so it cannot be skipped from the frontend.
- **Named guards** (`RouteGuards` in `src/middleware/index.ts`): `authenticateUser`, `requireActiveSubscription`, `requireFeature(name)`, `checkCredits(n)`, `requireOrganizationOwner`, `requireSuperAdmin`.
- **Plans (Super Admin).** `GET /admin/plans` (with `activeSubscribers`, `createdAt`), `POST /admin/plans`, `PUT /admin/plans/:id`, `DELETE /admin/plans/:id` (`409 PLAN_IN_USE` while organizations are subscribed, `409 PLAN_PROTECTED` for the trial plan). Default plans are seeded only into an empty table, so a deleted plan stays deleted.
- **Payment history.** Owner: `GET /subscription/payments` (now with `invoiceNumber`). Super Admin: `GET /admin/payments` for every organization.
- **Notifications to the owner** (in-app, plus email when mail is configured): trial ends in 1 day, trial expired, payment successful, payment failed, subscription renewed, credits below 10%.
- Tests: `src/tests/e2e/subscription-lock.e2e-spec.ts`.
