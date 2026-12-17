# MVC architecture

WaveNexa is a full-stack MVC-style application implemented as a modular layered
system. The backend and frontend use the same separation of responsibilities,
but the frontend is a React SPA, so its `View` is composed of React components
instead of server-rendered templates.

## Backend: NestJS MVC layers

Each business module follows this shape:

```text
src/<module>/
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

- `services/authentication-service/src/workspaces/controllers/`
- `services/authentication-service/src/workspaces/services/`
- `services/authentication-service/src/workspaces/repositories/`
- `services/authentication-service/src/voice/controllers/`
- `services/authentication-service/src/voice/services/`
- `services/authentication-service/src/voice/repositories/`

## Frontend: React MVC layers

The web application uses feature-first MVC because React does not have a
server-side template layer:

```text
apps/web/
  routes/             route controllers, guards, loaders, and composition
  foundation/<area>/
    models/           model facade (re-exports current types/schemas)
    controllers/      controller facade (re-exports current API hooks)
    views/            view facade (re-exports current React screens)
    types.ts          existing model types
    schemas.ts        existing model validation
    api.ts            existing controller/data hooks and mutations
    components/       existing views
  modules/<area>/     same structure for product modules
  lib/mock/           model-backed local API implementation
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

The models/, controllers/, and views/ directories are compatibility facades
around the existing files. This makes the MVC boundary visible and allows
imports to move to the explicit architecture without duplicating or rewriting
working feature code.

## Rules for new modules

1. Create a backend module with `controllers`, `services`, `repositories`,
   `dto`, and a module wiring file.
2. Keep Prisma access inside repositories or shared persistence services.
3. Expose response DTOs/view mappers rather than Prisma rows.
4. Create a frontend feature folder with `models`, `controllers`, and
   `views` facades over its existing `types`, `schemas`, `api`, and
   `components`; add route composition under `apps/web/routes`.
5. Keep mock API routes and real API routes contract-compatible.
6. Test controllers/routes, services/use cases, repositories, and views at
   their respective boundaries.

