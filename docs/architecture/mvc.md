# MVC architecture

GAVOX AI is organized module-first, with a strict Model–View–Controller split inside every module,
every sub-feature, and the app-wide folders of both applications. Each MVC folder keeps the
familiar layer folders (pages, api, dto, repositories, ...) inside it, so you can tell both what a
file is and which MVC role it plays from its path.

```text
Browser
  -> Controller   web: route table, guards, page handlers           api: HTTP controllers, guards, validators
  -> Service      web: API clients, React Query hooks, auth, state   api: use cases, providers, events
  -> Model        web: types, Zod schemas, constants                 api: entities, DTOs, repositories (Prisma)
  -> View         web: React components, layouts, UI kit             api: response mappers (to*View)
```

## Frontend (`frontend/src`)

```text
main.tsx
config/                       routes, module registry, navigation, runtime flags, site copy, SEO
routes/                     route table, error boundaries, thin route adapters
controllers/providers/                  app + auth providers (composition root)
services/
  api/ auth/ mock/            API client, auth adapters, mock backend
  contexts/                   organization + workspace context
  hooks/ utils/
models/
  types/ constants/
layouts/                    root, marketing, auth, dashboard, voice layouts + dashboard shell
assets/styles/              global CSS and fonts
shared/                       reusable across modules
  controllers/router/         Link, useRouter, dynamic, guards, page metadata
  services/                   org-scoped API client, hooks (useOrg, useCan, useApiMutation...), utils
  models/                     types, schemas
  views/                      components (DataTable, FormBuilder, pickers, lazy loading...), ui, icons
app/marketing/                marketing site (same MVC split as a module)
features/<module>/[<feature>/]
  controllers/pages/          route-level screens (page handlers)
  services/api/               React Query hooks and mutations (API client)
  services/hooks/ utils/      feature hooks and helpers (+ other service files)
  models/types/ schemas/ constants/
  views/components/ assets/
  index.ts                    the feature's public API
```

Modules: authentication, foundation, dashboard, organization, ai-core, voice-platform,
knowledge-platform, workflow, ai-agent-builder, crm, whatsapp, analytics, notifications, settings,
developer. A module with several features (for example `foundation/`, `organization/`,
`voice-platform/`) has one folder per feature, each with the same four MVC folders.

The sign-in and sign-up screens, and the split-screen layout of every auth page, live in
`src/modules/authentication/{components,pages,hooks,services,styles,types}`. The other auth pages and
the setup wizard stay in `features/authentication`.

The frontend flow is:

```text
Route (routes) -> page (controllers/pages)
  -> API hook / mutation (services/api) -> real REST client or mock API (src/services)
  -> typed model (models/types, models/schemas)
  -> React view (views/components)
```

Pages decide what to show and which hooks to call; components render state and emit user actions
and never call `fetch` directly. Other modules import a feature through its `index.ts`
(`@/features/organization/users`), never through its internal files.

## Backend (`backend/src`)

Express 5, organized by layer. Each layer has one folder per module (`controllers/departments/`,
`services/departments/`, `repositories/departments/` and so on).

```text
server.ts                     startup and graceful shutdown
app.ts                        the Express pipeline, shared by the server and the e2e tests
container/                    composition root: creates every repository and service once
config/  database/  prisma/   validated env, connection settings, Prisma client and unit of work
routes/                       paths with their middleware; routes/index.ts mounts /api/v1, routes/api/ mounts /api
middleware/                   request id, logging, security headers, rate limits, authentication, roles and permissions, validation, uploads, errors
validators/  dto/             request rules and the shapes they produce
controllers/                  read the request, call one service, send the result
services/                     business rules, transactions, domain events, audit calls
repositories/                 the only code that queries Prisma
models/                       rows and mappers to public views
interfaces/ types/ constants/ utils/ helpers/ events/ logs/ seed/
tests/                        unit/ e2e/ support/
```

The request flow is:

```text
HTTP request -> rate limit -> authenticate -> role / permission -> validation
  -> Controller -> Service -> Repository -> Prisma -> view mapper -> Controller response
```

Controllers must not contain Prisma queries or business rules. Repositories must not format HTTP
responses. Imports use one alias, `#app/*` (mapped to `src/` for TypeScript and Jest, to `dist/` at
runtime). The Prisma schema and migrations live in `backend/prisma/`, the API contract in
`backend/docs/openapi.json`.

## Rules for new modules

1. Backend: add `<module>` folders under `repositories`, `services`, `controllers`, `routes` and `dto`.
   Register the classes in `container/`, mount the routes in `routes/index.ts` and describe them in
   `docs/openapi.json` (a test fails when a route is missing there).
2. Keep Prisma access inside `repositories`.
3. Return view mappers (`models/`), never Prisma rows.
4. Frontend: create `frontend/src/features/<module>/{controllers,services,models,views}` and an
   `index.ts`; add its route in `src/routes/index.tsx` and its entry in
   `src/config/modules.ts`.
5. Keep mock API routes (`src/services/mock`) and real API routes contract-compatible.
6. Test controllers/routes, services/use cases, repositories and views at their boundaries.
