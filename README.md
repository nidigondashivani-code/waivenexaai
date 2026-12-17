# WaiveNexa AI

Monorepo for the WaiveNexa AI platform. The **Foundation Platform** is the enterprise core every module reuses:
organizations, workspaces, users, departments, teams, roles and permissions, API keys, webhooks, integrations,
notifications, activity and audit logs, storage, billing, security and settings. Business modules (Voice AI, WhatsApp AI,
CRM, agents, workflows, analytics…) must build on it and never re-implement auth, users, permissions, settings or organizations.

| Package | What |
| --- | --- |
| `apps/web` (`@wavenexa/web`) | React + Vite SPA: marketing site, sign-in, and the Foundation dashboard ([README](apps/web/README.md)) |
| `services/authentication-service` | NestJS + Prisma + PostgreSQL + Redis REST API for the Foundation ([README](services/authentication-service/README.md)) |
| `packages/ui-components` | Design system (Tailwind, Radix, Framer Motion, charts) |

The project uses a modular MVC-style architecture. Backend modules separate
controllers, services, repositories, DTOs and persistence models. The React
frontend separates route controllers, feature models/API hooks and view
components. See the [MVC architecture guide](docs/architecture/mvc.md).

## MVC folder structure

Existing feature code remains in place; the MVC folders are connector facades
that expose the same code through explicit module boundaries:

```text
services/authentication-service/src/
  <module>/
    controllers/       NestJS HTTP controllers
    services/          application and domain use cases
    repositories/      database and persistence access
    dto/               request/response models
    entities/          domain model projections

apps/web/
  routes/              route controllers, guards and page composition
  foundation/<module>/
    models/             types and schemas
    controllers/        API hooks and mutations
    views/               React page/view facades
    components/          existing React view components
    api.ts               existing data access hooks
  modules/voice-platform/<module>/
    models/             shared voice contracts
    controllers/        voice API hooks
    views/               voice page/view facades
```

The connector folders preserve the current implementation while making the
Model–View–Controller boundaries visible and importable. See
[docs/architecture/mvc.md](docs/architecture/mvc.md) for the full request flow
and rules for new modules.

## Quick local start

With Node 22.12+ run `npm install` and `npm run dev:local-api` from the root. In a second terminal run `npm run dev:web` with both public provider flags set to `api` as shown in `apps/web/.env.example`. Register a local account. Read the verification code in the API terminal. The development API uses its own database, automatically applies migrations and ignores service env files. It simulates ElevenLabs to conserve credits. Install Ollama separately for local AI replies.

This single-user mode uses PGlite with pgvector on a loopback socket. Use it only on a trusted machine. Data and local signing keys persist under `services/authentication-service/.local-data/`. Run one instance per directory. For a disposable database after building, run `node scripts/local-api.mjs --temporary`. Run `npm run audit:routes` with the API online to compare organization requests against OpenAPI.

## Native PostgreSQL setup

Use Node.js 22.12+ and PostgreSQL with pgvector. Create a local database owned by the app role and enable `CREATE EXTENSION IF NOT EXISTS vector;` in that database as an administrator. Redis is optional for single-process development.

1. Run `npm install` at the repository root.
2. Copy each service template only if you have no existing local file. Use `services/authentication-service/.env.example` and `apps/web/.env.example` as templates for each directory's `.env.local`.
3. Set independent JWT, token hash and encryption secrets. Check that DATABASE_URL and DIRECT_URL target your local database. Clear the CA setting for a local non-TLS connection. Existing environment variables take precedence.
4. Run `npm run prisma:generate -w @wavenexa/authentication-service`, then `npm run prisma:deploy -w @wavenexa/authentication-service` against the local database.
5. In separate terminals run `npm run dev:auth-api` and `npm run dev:web`. Check [database health](http://localhost:4000/api/v1/health/db) and open [the app](http://localhost:3000). Both public provider flags should be `api` for real sessions.

For agent replies install Ollama locally, start its service and run `ollama pull qwen2.5:7b`. Set LLM_PROVIDER to `none` to disable replies. For document extraction install Tesseract and run `python -m pip install -r services/knowledge-ingestion/requirements.txt` in a virtual environment, then `python services/knowledge-ingestion/server.py`. See [knowledge configuration](docs/architecture/knowledge-platform.md).

Run `npm run test:auth-api`, `npm run test:web`, `npm run build:auth-api` and `npm run build:web` before deployment. Configure the public API URL before building the web app.
