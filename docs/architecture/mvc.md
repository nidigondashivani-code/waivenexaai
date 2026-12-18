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

```text
main.ts, app.module.ts, app.setup.ts
config/                       validated env + AppConfigService
database/                     connection config (URLs, TLS)
prisma/                       PrismaService, unit of work, Prisma errors, generated client
common/                       cross-cutting, same MVC split
  controllers/                decorators, filters, guards, middleware, http helpers
  services/                   cache, context, events, json, locale, password, rbac, security
  models/                     interfaces, repositories
  health/                     health check feature
shared/
  controllers/decorators/  models/{entities,repositories,types}/  services/{mail, member directory}
modules/<module>/[<feature>/]
  controllers/                *.controller.ts + guards/ middlewares/ validators/ decorators/ interceptors/
  services/                   *.service.ts + providers/ events/ exceptions/ utils/ strategies/ adapters
  models/                     entities/ dto/ repositories/ interfaces/ constants/
  views/                      response mappers (to*View) and serializers
  <module>.module.ts          NestJS wiring
```

The request flow is:

```text
HTTP request -> Controller -> DTO validation (models/dto) -> Service (use case)
  -> Repository (models/repositories) -> Prisma -> View mapper (views/) -> Controller response
```

Controllers must not contain Prisma queries or business rules. Repositories must not format HTTP
responses. Services own authorization-aware use cases, transactions, domain events and audit
calls. Imports that climb two or more folders use the package.json subpath aliases `#common/*`,
`#config/*`, `#database/*`, `#prisma/*`, `#shared/*` and `#modules/*` (mapped to `src/` for
TypeScript and Jest, to `dist/` at runtime). The Prisma schema and migrations live in `backend/prisma/`.

## Rules for new modules

1. Backend: create `backend/src/modules/<module>/{controllers,services,models,views}` and a
   `<module>.module.ts`; register it in `app.module.ts` (or in the `FoundationModule` registry for
   foundation features).
2. Keep Prisma access inside `models/repositories` or shared persistence services.
3. Return view mappers (`views/`) or response DTOs, never Prisma rows.
4. Frontend: create `frontend/src/features/<module>/{controllers,services,models,views}` and an
   `index.ts`; add its route in `src/routes/index.tsx` and its entry in
   `src/config/modules.ts`.
5. Keep mock API routes (`src/services/mock`) and real API routes contract-compatible.
6. Test controllers/routes, services/use cases, repositories and views at their boundaries.
