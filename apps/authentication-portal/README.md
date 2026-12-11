# @wavenexa/authentication-portal

The sign-up, sign-in and onboarding front end for WaveNexa AI. Built with Next.js App Router and
`@wavenexa/ui-components`, and talks to `services/authentication-service`.

## Run locally

```bash
# 1. API (see services/authentication-service/README.md): Postgres, .env, migrate
npm run db:up -w @wavenexa/authentication-service
npm run prisma:deploy -w @wavenexa/authentication-service
npm run dev:auth-api                       # http://localhost:4000/api/v1 · Swagger /docs

# 2. Portal
cp apps/authentication-portal/.env.example apps/authentication-portal/.env.local
npm run dev:auth                           # http://localhost:3000
npm run test:auth                          # Vitest
```

In development, OTP codes and password-reset links are printed to the API console (`DevMail`).

## Pages

| Route | Purpose |
| --- | --- |
| `/` | Welcome |
| `/register` | Name, email, password with live strength meter (client checks + `POST /auth/password-strength`), terms, OAuth |
| `/verify-email?email=` | 6-digit OTP (paste/autofill), remaining attempts, resend cooldown. Signs the user in on success |
| `/login` | Email/password, **Remember me** (30-day vs browser-session refresh cookie), Google / Microsoft / GitHub |
| `/forgot-password` | Request reset link (same response whether or not the account exists) |
| `/reset-password?token=` | New password + confirm. Single-use token; all sessions are revoked |
| `/onboarding/organization` | Organization registration: name, URL slug, size, industry. Creator becomes OWNER |
| `/onboarding/workspace` | First workspace in the org (OWNER/ADMIN only) |
| `/auth/callback` | OAuth landing: exchanges the refresh cookie for an access token |
| `/account` | Profile, organizations and roles, **session management** (list, sign out one, sign out others) |

## How auth works here

- **Access token (JWT, 15 min)** is kept **in memory only** (`lib/api/client.ts`), never in localStorage.
- **Refresh token** is an httpOnly cookie scoped to `/api/v1/auth/refresh`, rotated on every use.
  On page load `AuthProvider` calls `/auth/refresh` to restore the session. Concurrent refreshes share one request,
  because a parallel second refresh would trip the server's reuse detection and revoke the session.
- **401 handling**: `request()` refreshes once and retries. If the refresh fails, the user is signed out locally.
- **Middleware** (`middleware.ts`) redirects using a non-sensitive `wn_authed` hint cookie: anonymous users go from
  `/account` and `/onboarding/*` to `/login?next=…`, and signed-in users go from `/login` and `/register` to `/account`.
  This is UX only. The API enforces auth, and pages re-check with `useRequireAuth()`.
- **RBAC**: `/auth/me` returns memberships with `role` and `permissions`, and the UI hides actions the role can't perform.
  The API's guards are authoritative.
- `?next=` redirects are restricted to same-origin paths (`safeNext`).

## Tests

`tests/` (Vitest + Testing Library) covers validation (mirrors the server password policy), the open-redirect guard,
the API client (error normalisation, bearer token, refresh-and-retry, single-flight refresh, sign-out on failed refresh),
the OTP input, and the middleware redirects.
