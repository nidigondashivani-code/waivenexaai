# @wavenexa/web

The WaveNexa AI platform as one Next.js App Router application: the public marketing site, sign-up and
sign-in, the organization setup wizard and the SaaS dashboard. It replaces the separate
`authentication-portal` and `marketing-website` apps. Everything uses the shared design system,
`@wavenexa/ui-components`: the same components, Manrope / DM Mono typography, blue accent, lucide icons and
Framer Motion presets.

## Run locally

```bash
# 1. API (see services/authentication-service/README.md): Postgres, .env, migrate
npm run db:up -w @wavenexa/authentication-service
npm run prisma:deploy -w @wavenexa/authentication-service
npm run dev:auth-api                       # http://localhost:4000/api/v1, Swagger at /docs

# 2. Platform
cp apps/web/.env.example apps/web/.env.local
npm run dev:web                            # http://localhost:3000
npm run test:web                           # Vitest
npm run build:web
```

The API's `FRONTEND_URL` must be `http://localhost:3000`. CORS, OAuth callbacks and password-reset links depend on it.
In development, OTP codes and reset links are printed to the API console.

## Structure

```
app/
  layout.tsx                 Root: fonts, metadata, <Providers> (theme, session, toasts)
  (marketing)/               Public · Marketing layout (navbar + footer, always light)
    page.tsx                 Landing page
    features/page.tsx        All products
    features/[slug]/page.tsx Feature detail pages (static, one per module)
  (auth)/                    Public · Authentication layout (AuthShell, mounted once)
    login, register, verify-email, forgot-password, reset-password, auth/callback
    onboarding/              Protected · organization setup wizard
  (dashboard)/               Protected · Dashboard layout (sidebar, top bar, client guard)
    dashboard/page.tsx       Foundation Dashboard (widgets, charts, recent activity, system health)
    dashboard/<foundation>/  organization, workspaces, users, departments, teams, roles, permissions, api-keys,
                             webhooks, integrations, notifications, activity, audit, storage, billing, security,
                             developer, settings
    dashboard/account/       My account: profile, password, 2FA, sessions
    dashboard/<module>/      Business modules (agents, voice, whatsapp, crm, …): landing pages only, not built yet
  (auth)/invite/             Public · accept an invitation
config/
  routes.ts                  Route map + access rules (public / guest-only / protected), safeNext, loginUrl
  modules.ts                 Module registry: feature slug ↔ dashboard path, icons, groups
  navigation.ts              Sidebar sections + breadcrumbs, derived from modules.ts
  module-guides.ts           First-run content for each dashboard module
components/
  providers.tsx              ThemeProvider (blue accent; marketing forced light) + AuthProvider + Toaster
  marketing/                 Navbar, footer, landing sections, feature-page sections, animated visuals
  auth/                      AuthShell, OAuth buttons, password field, onboarding steps
  onboarding/                Wizard steps + draft persistence
  dashboard/                 Shell + guard, sidebar, top bar (org/workspace switchers, Ctrl K search, quick actions,
                             notifications, Ctrl J assistant panel, help, apps, profile), org + workspace context
foundation/
  shared/                    Reused by every module: DataTable, FormBuilder/FormDrawer, confirm modal, pickers,
                             file upload, display + state components, useOrg/useCan, org-scoped API client, query keys
  <module>/                  types.ts, schemas.ts (Zod), api.ts (React Query hooks), components/ (see departments/)
lib/
  api/                       Typed client for services/authentication-service
  auth/                      AuthProvider, useAuth, useRequireAuth, session-hint cookie
  site.ts, feature-pages.ts  Marketing copy (sample figures, customers and testimonials: replace before launch)
middleware.ts                Route guards (see below)
```

To add a Foundation-based business module, build its screens from `foundation/shared` (copy the structure of
`foundation/departments`), gate it with permissions from `useCan`, and never re-implement auth, users, roles or settings.

To add a business module landing page, add it to `config/modules.ts`, `config/module-guides.ts` and `lib/feature-pages.ts`, and create
`app/(dashboard)/dashboard/<id>/page.tsx`. The sidebar, feature page, sitemap and middleware redirect pick it up automatically.

## Routing and guards

| Visitor | Route | Result |
| --- | --- | --- |
| Signed out | `/dashboard/**`, `/onboarding` | → `/login?next=<requested path>`; after sign-in they return there |
| Signed in | `/login`, `/register` | → `next` (if same-origin and safe) or `/dashboard` |
| Signed in | `/features/<slug>` | → the matching module, e.g. `/features/voice-ai` → `/dashboard/voice` |
| Signed out | `/features/<slug>` | Feature page with **Start free trial** (`/register`) and **Log in** (`/login?next=/dashboard/<module>`) |
| Signed in, no organization | `/dashboard/**`, any sign-in | → `/onboarding` |

`middleware.ts` decides before rendering, using the `wn_authed` session-hint cookie. The hint grants nothing: the API
authorises every request with the in-memory access token and the httpOnly refresh cookie. `DashboardShell` and
`useRequireAuth` confirm the session with the API on the client. If the hint was stale they clear it and send the user to
`/login?next=…`. `safeNext` only accepts same-origin relative paths, which prevents open redirects.

Legacy URLs redirect permanently: `/account` goes to `/dashboard/account`, and `/onboarding/organization` and `/onboarding/workspace` go to `/onboarding`.

## Sign-up flow

`/register` → `/verify-email` (6-digit OTP signs the user in) → `/onboarding`:

1. **Organization**: name, URL slug, size, industry
2. **Region**: country, time zone, currency, language (pre-filled from the browser; lists come from `/reference/*`)
3. **Workspace**: the first workspace inside the tenant
4. **Launch**: creates the organization, applies localization, creates the workspace and reloads the session, showing live progress

The wizard draft and the IDs of anything already created are kept in `sessionStorage`, so a retry or a page reload never
creates duplicates. When it finishes, the user lands on `/dashboard?welcome=1`, the Foundation Dashboard.

## Theme

`<html data-accent="blue">` is set statically, so there's no accent flash. The platform uses the white theme only
(there is no dark mode). Animations respect `prefers-reduced-motion`.
