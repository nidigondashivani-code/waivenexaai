# WaiveNexa AI

Monorepo for the WaiveNexa AI platform. The **Foundation Platform** is the enterprise core every module reuses:
organizations, workspaces, users, departments, teams, roles and permissions, API keys, webhooks, integrations,
notifications, activity and audit logs, storage, billing, security and settings. Business modules (Voice AI, WhatsApp AI,
CRM, agents, workflows, analytics…) must build on it and never re-implement auth, users, permissions, settings or organizations.

| Package | What |
| --- | --- |
| `apps/web` (`@wavenexa/web`) | React + Vite SPA: marketing site, sign-in, and the Foundation dashboard ([README](apps/web/README.md)) |
| `apps/api` | NestJS + Prisma + PostgreSQL + Redis REST API for the Foundation ([README](apps/api/README.md)) |
| `packages/ui` | Design system (Tailwind, Radix, Framer Motion, charts) |

The project uses a modular MVC-style architecture. Backend modules separate
controllers, services, repositories, DTOs and persistence models. The React
frontend separates route controllers, feature models/API hooks and view
components. See the [architecture guide](docs/architecture/mvc.md).

## Folder structure

```text
apps/
  web/                 React SPA (Vite, React Router, React Query, Tailwind) - see apps/web/README.md
    src/
      main.tsx         entry
      app/             app-level pages outside the dashboard (marketing site: app/marketing)
      routes/          route table, guards, error boundaries, thin route adapters
      layouts/         root, marketing, auth, dashboard and voice layouts (+ dashboard shell parts)
      providers/       app providers (theme, query client, auth)
      contexts/        organization and workspace context
      services/        api client, auth adapters, mock backend
      config/          routes, module registry, navigation, runtime flags, site copy, SEO
      assets/styles/   global CSS and fonts
      hooks/ utils/ types/ constants/   app-wide helpers (reusable ones live in shared/)
      shared/          components, ui, icons, hooks, services, utils, types (+ router, schemas)
      modules/         authentication, foundation, dashboard, organization, ai-core, voice-platform,
                       knowledge-platform, workflow, ai-agent-builder, crm, whatsapp, analytics,
                       notifications, settings, developer
  api/                 NestJS API (Prisma, PostgreSQL / Supabase) - see apps/api/README.md
    src/
      config/          validated env
      common/          guards, RBAC, cache, HTTP helpers, filters, health check
      database/        database connection config (URLs, TLS)
      prisma/          PrismaService, unit of work, Prisma errors, generated client
      shared/          mail, member directory, shared entities and decorators
      modules/         auth, foundation, organization, ai-core, voice-platform, knowledge-platform,
                       workflow, ai-agent-builder, crm, whatsapp, analytics, notifications, settings, developer
  design-system/       design-system showcase (Next.js)
packages/
  ui/                  @wavenexa/ui - component library + Tailwind theme
  types/               @wavenexa/types - shared API types
  config/              @wavenexa/config - shared TypeScript base config
  utils/ shared/       reserved for shared code
prisma/                schema.prisma + migrations (used by apps/api via prisma.config.ts)
services/              devops-service, knowledge-ingestion (Python) and AI agent stubs
infrastructure/        Docker, Compose, Kubernetes, nginx, monitoring
docs/  scripts/  tests/
```

Every feature uses the same layers. Frontend: `api/` (React Query hooks), `types/`, `schemas/` (Zod),
`constants/`, `components/`, `pages/`, `hooks/`, `utils/`. Backend: `controllers/`, `dto/`, `services/`,
`repositories/`, `entities/`, `interfaces/`, `providers/`, `guards/`, `events/`, `exceptions/`, `utils/`
and a `<module>.module.ts`. Every module and sub-feature has the full set; empty ones hold a `.gitkeep`
until code lands. Modules with several features (for example `foundation/`, `organization/`,
`voice-platform/`) keep one folder per feature, each with the same layers.

Imports: the web app uses `@/` for `apps/web/src` (for example `@/shared/components`,
`@/modules/organization/users`). The API uses package.json subpath imports for anything more than one
level away: `#common/*`, `#config/*`, `#database/*`, `#prisma/*`, `#shared/*`, `#modules/*`. See
[docs/architecture/mvc.md](docs/architecture/mvc.md) for the request flow and rules for new modules.

## Quick local start

With Node 22.12+ run `npm install` and `npm run dev:local-api` from the root. In a second terminal run `npm run dev:web` with both public provider flags set to `api` as shown in `apps/web/.env.example`. Register a local account. Read the verification code in the API terminal. The development API uses its own database, automatically applies migrations and ignores service env files. It simulates ElevenLabs to conserve credits. Install Ollama separately for local AI replies.

This single-user mode uses PGlite with pgvector on a loopback socket. Use it only on a trusted machine. Data and local signing keys persist under `apps/api/.local-data/`. Run one instance per directory. For a disposable database after building, run `node scripts/local-api.mjs --temporary`. Run `npm run audit:routes` with the API online to compare organization requests against OpenAPI.

## Native PostgreSQL setup

Use Node.js 22.12+ and PostgreSQL with pgvector. Create a local database owned by the app role and enable `CREATE EXTENSION IF NOT EXISTS vector;` in that database as an administrator. Redis is optional for single-process development.

1. Run `npm install` at the repository root.
2. Copy each service template only if you have no existing local file. Use `apps/api/.env.example` and `apps/web/.env.example` as templates for each directory's `.env.local`.
3. Set independent JWT, token hash and encryption secrets. Check that DATABASE_URL and DIRECT_URL target your local database. Clear the CA setting for a local non-TLS connection. Existing environment variables take precedence.
4. Run `npm run prisma:generate -w @wavenexa/api`, then `npm run prisma:deploy -w @wavenexa/api` against the local database.
5. In separate terminals run `npm run dev:auth-api` and `npm run dev:web`. Check [database health](http://localhost:4000/api/v1/health/db) and open [the app](http://localhost:3000). Both public provider flags should be `api` for real sessions.

For agent replies install Ollama locally, start its service and run `ollama pull qwen2.5:7b`. Set LLM_PROVIDER to `none` to disable replies. For document extraction install Tesseract and run `python -m pip install -r services/knowledge-ingestion/requirements.txt` in a virtual environment, then `python services/knowledge-ingestion/server.py`. See [knowledge configuration](docs/architecture/knowledge-platform.md).

Run `npm run test:auth-api`, `npm run test:web`, `npm run build:auth-api` and `npm run build:web` before deployment. Configure the public API URL before building the web app.
