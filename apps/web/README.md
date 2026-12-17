# @wavenexa/web

The WaveNexa AI platform as one React single-page application (React 19, Vite, React Router 7): the public marketing site, sign-up and
sign-in, the organization setup wizard and the SaaS dashboard. It replaces the separate
`authentication-portal` and `marketing-website` apps. Everything uses the shared design system,
`@wavenexa/ui`: the same components, Manrope / DM Mono typography, blue accent, lucide icons and
Framer Motion presets.

## Run locally

```bash
npm run dev:web                            # http://localhost:3000, no backend needed
npm run test:web                           # Vitest
npm run build:web
```

By default the platform runs on **dummy authentication and mock data**. It needs no database or API.

### Demo accounts

They share the password you set as `VITE_MOCK_PASSWORD` in `.env.local`. While it is unset they cannot sign in.
Changing it reseeds the mock data.

| Email | Role | Can |
| --- | --- | --- |
| superadmin@waivenexa.ai | Super Admin (organization owner) | Everything, including billing and deleting the organization |
| admin@waivenexa.ai | Organization Admin | People, security, integrations, developer settings |
| manager@waivenexa.ai | Manager | Departments, teams, invitations, activity |
| employee@waivenexa.ai | Employee | Day-to-day use, read-only organization data |

The login page never shows these accounts. In development:
- sign-up verification codes are always `123456`;
- the forgot-password screen links straight to the reset page.

Data lives in the browser:
- **Mock data:** seeded from `src/services/mock/data/*.json` and generated seeds, saved in `localStorage` (`wn_mock_db`).
- **Session:** saved in `localStorage` as `wn_session`.

Changes persist across reloads. Use **Profile menu → Reset demo data** to start over.

### Switching to a real backend

Two variables in `.env.local` (see `.env.example`) choose the backends. Pages, hooks and modules don't change.

| Variable | `mock` (default) | `api` |
| --- | --- | --- |
| `VITE_AUTH_PROVIDER` | Dummy accounts, session in localStorage | apps/api (JWT access token + refresh cookie) |
| `VITE_DATA_SOURCE` | In-browser mock API (`src/services/mock`) | `VITE_API_URL` |

- **Auth seam:** `src/services/auth/adapters`. Every sign-in goes through the `AuthAdapter` interface (`restore`, `signIn`, `establish`, `loadProfile`, `signOut`, `onSessionEnded`). For Supabase Auth, add `adapters/supabase.ts` and select it in `adapters/index.ts`.
- **Data seam:** `src/services/api/client.ts`. Every module calls `request()` / `orgApi(orgId)`. With mock data these are answered by `src/services/mock`, a router with the same routes, response shapes, permission checks and error codes as the API. To move a module to Supabase, swap the `queryFn`s in `foundation/<module>/api.ts`. Components only use the hooks.

With the real API:

```bash
# Start PostgreSQL with pgvector and configure the local database as described in the root README.
npm run prisma:deploy -w @wavenexa/api
npm run dev:auth-api                       # http://localhost:4000/api/v1, Swagger at /docs
# apps/web/.env.local: VITE_AUTH_PROVIDER=api, VITE_DATA_SOURCE=api
```

The API's `FRONTEND_URL` must be `http://localhost:3000`. CORS, OAuth callbacks and password-reset links depend on it.

## Structure

```
index.html                   Entry HTML: default <head> tags (from src/config/seo.ts)
src/
  main.tsx                   Fonts, global CSS, the router
  app/
    marketing/               Landing + feature pages: components/, pages/, constants/feature-pages.ts
  hooks/, utils/, types/, constants/   App-wide helpers (reusable code goes in shared/)
  routes/
    index.tsx                The route tree: every URL, lazy layouts and pages, titles (handle.meta), guard
    boundaries.tsx           Error boundaries (per layout) and the 404 page for unknown slugs/sections
    not-found.tsx
    dashboard/               Thin route adapters for pages with URL params (knowledge, voice agent/conversation)
  layouts/
    root-layout.tsx          <AppProviders>, document metadata, scroll restoration
    marketing-layout.tsx     Public · navbar + footer, always light
    auth-layout.tsx          Public · AuthShell, mounted once
    dashboard-layout.tsx     Protected · dashboard shell + client guard; voice-layout.tsx adds the voice player
    dashboard/               Shell parts: sidebar, top bar, header (switchers, Ctrl K search, quick actions,
                             notifications, Ctrl J assistant panel, menus)
  providers/                 app-providers.tsx (theme, query client, toasts), auth-provider.tsx (useAuth)
  contexts/                  Organization + workspace context
  services/
    api/                     Typed client (real API, or the mock API when DATA_SOURCE=mock)
    auth/                    Session hint cookie, roles, landing, demo accounts; adapters/ (mock + JWT api)
    mock/                    Mock API: router, core tables + seed, one module per feature, data/*.json
  config/
    routes.ts                Route map + access rules (public / guest-only / protected), safeNext, loginUrl
    modules.ts               Module registry: feature slug <-> dashboard path, icons, groups
    navigation.ts            Sidebar sections + breadcrumbs, derived from modules.ts
    runtime.ts               VITE_AUTH_PROVIDER / VITE_DATA_SOURCE
    site.ts, seo.ts          Marketing copy; default metadata, robots.txt and sitemap.xml (see vite.config.ts)
  assets/styles/             globals.css, fonts.css
  shared/                    Reused everywhere: DataTable, FormBuilder/FormDrawer, confirm modal, pickers, file
                             upload, display + state components, lazy loading + skeletons, route errors,
                             hooks (useOrg, useCan, useApiMutation...), router/ (Link, useRouter, dynamic, guards,
                             metadata), icons/, utils/ (validation, chunk errors), types/, schemas/
  modules/
    authentication/          Sign-in flows: components/, pages/ (login, register, ...); account/ (profile, 2FA)
    dashboard/               Home dashboard
    organization/            Organization profile; departments/, teams/, users/, workspaces/
    foundation/              activity/, audit/, billing/, integrations/, permissions/, roles/, security/, storage/
    developer/               Developer portal; apikeys/, webhooks/
    notifications/, settings/
    voice-platform/          Voice Platform (see "Voice Platform" below); shared/ and providers/ are module-internal
    knowledge-platform/      Knowledge Platform: pages/ per section, api/, types/, constants/, components/
    workflow/, ai-agent-builder/, crm/, whatsapp/, analytics/, ai-core/   Reserved (standard folders, no code yet)
public/                      favicon.svg, opengraph-image.png
tests/                       Vitest (unit, mock API, smoke)
```

Every feature folder uses the same layout: `api/` (React Query hooks and mutations), `types/`, `schemas/` (Zod),
`constants/`, `components/`, `pages/` (route-level screens), `hooks/`, `utils/`, and an `index.ts` that is the
feature's public API. Import with the `@/` alias (`@/shared/components`, `@/modules/organization/users`);
relative imports are kept only for siblings or one level up inside a feature.

To add a Foundation-based business module, build its screens from `src/shared` (copy the structure of
`src/modules/organization/departments`), gate it with permissions from `useCan`, and never re-implement auth, users, roles or settings.

To add a business module, add it to `src/config/modules.ts` and `src/app/marketing/constants/feature-pages.ts` (its public feature page). Once its
dashboard exists, set `dashboardPath`: the app launcher, search, breadcrumbs and the signed-in feature-page redirect then
link to it. Until then the dashboard doesn't link to it at all.

## Voice Platform

`/dashboard/voice` is the voice infrastructure every voice business module (AI Receptionist, AI Sales Agent,
AI Recruiter …) builds on. None of them talks to a vendor: they use the `voice/*` API and the shared types.

```
src/modules/voice-platform/
  shared/                    types (the API contract), voice API client, audio player, UI kit, pickers, constants
  providers/                 Provider layer (no React):
    core/                    VoiceProvider interface, errors, text preparation (pronunciation, pauses)
    catalog.ts               Every known provider; future ones are listed with available: false
    registry.ts              provider key → adapter factory
    elevenlabs/              ElevenLabs adapter (REST, no SDK) + mapper
    gateway/                 Client for the backend voice gateway (${VITE_API_URL}/voice/gateway/*)
    manager/                 Voice Providers screen
  dashboard, library, profiles, agents, cloning, voice-changer, call-engine, conversation, recordings,
  analytics, knowledge, workflow, settings
src/services/mock/modules/voice/      Mock voice backend (holds provider keys, calls the gateway); data in src/services/mock/data/voice
```

- **Demo mode (default).** ElevenLabs is registered without a key: the library is a seeded catalog and previews
  use the browser's speech engine with the same settings (labelled "simulated").
- **Live mode.** Add an ElevenLabs API key under Voice Providers. The key is tested, then speech, voice sync and
  instant cloning go to ElevenLabs through the gateway. In development the backend's `ELEVENLABS_API_KEY` works too.
- **Adding a provider.** Implement `VoiceProvider` in `providers/<key>/adapter.ts`, register it in `registry.ts`,
  set `available: true` in `catalog.ts` and allow its API host in the backend voice gateway. Nothing else changes.
- **Database.** Prisma models `Voice*` (`voice_providers`, `voices`, `voice_profiles`, `voice_clones`, `voice_agents`,
  `voice_calls`, `voice_sessions`, `voice_transcripts`, `voice_recordings`, `voice_workflows`, `voice_settings`,
  `voice_analytics`, plus knowledge, favorites and changer presets) in apps/api, migration
  `20261214120000_voice_platform`. Provider keys are stored encrypted there (`apiKeyEncrypted`).
- **Not built yet:** telephony carriers (calls are simulated), CRM and WhatsApp connectors (configuration only).
- **Permissions:** `voice:read`, `voice:create`, `voice:delete`, `voice:publish`, `voice:clone`, `voice:manage`.

## Routing and guards

| Visitor | Route | Result |
| --- | --- | --- |
| Signed out | `/dashboard/**`, `/onboarding` | → `/login?next=<requested path>`; after sign-in they return there |
| Signed in | `/login`, `/register` | → `next` (if same-origin and safe) or `/dashboard` |
| Signed in | `/features/<slug>` | → the matching module, e.g. `/features/voice-ai` → `/dashboard/voice` |
| Signed out | `/features/<slug>` | Feature page with **Start free trial** (`/register`) and **Log in** (`/login?next=/dashboard/<module>`) |
| Signed in, no organization | `/dashboard/**`, any sign-in | → `/onboarding` |

After a sign-in, `src/services/auth/landing.ts` picks the page from the role in `/auth/me`: managers start on
`/dashboard/workspaces`, everyone else on `/dashboard`, whose widgets and sidebar are filtered by permission. A `next`
page wins if the role may open it. The API has no platform-level super admin: an organization `OWNER` is treated as an
organization admin, and `SUPER_ADMIN` only exists in the mock data.

The route guard (`src/shared/router/guards.ts`, run by the router before every navigation) decides before rendering, using the `wn_authed` session-hint cookie. The hint grants nothing: the API
authorises every request with the in-memory access token and the httpOnly refresh cookie. `DashboardShell` and
`useRequireAuth` confirm the session with the API on the client. If the hint was stale they clear it and send the user to
`/login?next=…`. `safeNext` only accepts same-origin relative paths, which prevents open redirects.

Legacy URLs redirect (in the same guard): `/account` goes to `/dashboard/account`, and `/onboarding/organization` and `/onboarding/workspace` go to `/onboarding`.

## Sign-up flow

`/register` → `/verify-email` (6-digit OTP signs the user in) → `/onboarding`:

1. **Organization**: name, URL slug, size, industry
2. **Region**: country, time zone, currency, language (pre-filled from the browser; lists come from `/reference/*`)
3. **Workspace**: the first workspace inside the tenant
4. **Launch**: creates the organization, applies localization, creates the workspace and reloads the session, showing live progress

The wizard draft and the IDs of anything already created are kept in `sessionStorage`, so a retry or a page reload never
creates duplicates. When it finishes, the user lands on `/dashboard?welcome=1`, the Foundation Dashboard.

## Performance conventions

- **Load on first use.** Dialogs, drawers and secondary tabs go through `lazyOverlay` / `lazySection`
  (`src/shared/components/lazy/lazy-loaders.tsx`), charts through its `AreaChart` / `BarChart`. They show a placeholder and
  recover from a failed download; a bare `React.lazy` does neither.
- **Animation.** Use `m.*` from `framer-motion/m`, never `motion.*`, inside a layout wrapped in `<MotionFeatures>`.
  `Reveal` and `Stagger` are plain CSS and need no wrapper. Above the fold use the `rise` preset: text that starts
  transparent delays the largest paint.
- **Search boxes** that drive a query use `DebouncedSearch`; list queries pass React Query's `signal` so stale requests are cancelled.
- **Cached data** is keyed by organization id first. It is dropped when the organization changes, and all of it on sign-out.

## Theme

`<html data-accent="blue">` is set statically, so there's no accent flash. The platform uses the white theme only
(there is no dark mode). Animations respect `prefers-reduced-motion`.

## Knowledge Platform

Open the Knowledge Platform from the dashboard sidebar or at `/dashboard/knowledge`.
The default local demo stores records in browser storage and supports keyword retrieval
against uploaded text and FAQs. Use the Foundation API for PostgreSQL persistence and
provider-backed indexing. See [Knowledge Platform operation and API](../../docs/architecture/knowledge-platform.md).
