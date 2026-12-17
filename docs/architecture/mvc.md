# MVC architecture

WaveNexa is a full-stack MVC-style application implemented as a modular layered
system. The backend and frontend use the same separation of responsibilities,
but the frontend is a React SPA, so its `View` is composed of React components
instead of server-rendered templates.

## Backend: NestJS MVC layers

Each business module follows this shape:

```text
src/modules/<module>/
  controllers/       HTTP transport and request mapping (Controller)
  dto/               input/output contracts and validation
  services/          application and domain use cases
  repositories/      persistence queries and transactions (Model access)
  entities/          domain-facing model projections/value objects
  validators/        reusable domain validation
  <module>.module.ts dependency wiring
```

The request flow is:

```text
HTTP request
  -> Controller
  -> DTO validation
  -> Service/use case
  -> Repository
  -> Prisma model/database
  -> Service response mapper
  -> Controller response
```

Controllers must not contain Prisma queries or business rules. Repositories
must not format HTTP responses. Services own authorization-aware use cases,
transactions, domain events, and audit calls. Prisma remains the persistence
model; response DTOs and `to*View` mappers are the API view model.

Examples:

- `apps/api/src/modules/organization/workspaces/{controllers,services,repositories}/`
- `apps/api/src/modules/voice-platform/{controllers,services,repositories}/`

Cross-cutting code lives outside `modules/`: `src/config` (validated env), `src/common` (guards, RBAC,
cache, HTTP helpers, filters), `src/database` (connection config), `src/prisma` (PrismaService, unit of work, generated client) and
`src/shared` (mail, member directory, shared entities and decorators). Imports that would climb two or
more folders use the package.json subpath aliases `#common/*`, `#config/*`, `#database/*`, `#prisma/*`, `#shared/*`
and `#modules/*` (mapped to `src/` for TypeScript and Jest, to `dist/` at runtime).

## Frontend: React MVC layers

The web application is feature-first; the MVC roles map to folders inside each feature:

```text
apps/web/src/
  routes/             route table, guards, lazy loading, page composition (Controller: navigation)
  layouts/            layout routes and the dashboard shell
  modules/<module>/[<feature>/]
    types/ schemas/   Model: typed contracts and Zod validation
    api/              Controller: React Query hooks, mutations, cache invalidation
    pages/            View: route-level screens
    components/       View: building blocks of those screens
    hooks/ utils/ constants/
    index.ts          the feature's public API (what routes and other modules import)
  shared/             reusable views, hooks and helpers used by every module
  services/           API client, auth adapters, mock API (model-backed local implementation)
```

The frontend flow is:

```text
Route/controller
  -> feature API hook or mutation
  -> real REST client or mock API
  -> typed model
  -> React view component
```

Routes decide navigation, guards, lazy loading, and page composition. API
hooks/controllers coordinate calls and cache invalidation. Components render
state and emit user actions; they should not contain direct `fetch` calls or
database assumptions.

Other modules import a feature through its `index.ts` (for example
`@/modules/organization/users`), not through its internal files.

## Rules for new modules

1. Create a backend module under `apps/api/src/modules/<module>` with `controllers`, `services`,
   `repositories`, `dto` and a module wiring file; register it in `app.module.ts` (or in the
   `FoundationModule` registry for foundation features). Add other layers only when needed.
2. Keep Prisma access inside repositories or shared persistence services.
3. Expose response DTOs/view mappers rather than Prisma rows.
4. Create a frontend feature under `apps/web/src/modules/<module>` with `types`, `schemas`, `api`,
   `components`, `pages` and an `index.ts`; add its route to `apps/web/src/routes/index.tsx` and its
   entry to `src/config/modules.ts`.
5. Keep mock API routes (`src/services/mock`) and real API routes contract-compatible.
6. Test controllers/routes, services/use cases, repositories, and views at
   their respective boundaries.
