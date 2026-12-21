# GAVOX AI

Monorepo for the GAVOX AI platform. The **Foundation Platform** is the enterprise core every module reuses:
organizations, workspaces, users, departments, teams, roles and permissions, API keys, webhooks, integrations,
notifications, activity and audit logs, storage, billing, security and settings. Business modules (Voice AI, WhatsApp AI,
CRM, agents, workflows, analytics…) must build on it and never re-implement auth, users, permissions, settings or organizations.

| Package | What |
| --- | --- |
| `frontend` (`@wavenexa/web`) | React + Vite SPA: marketing site, sign-in, and the Foundation dashboard ([README](frontend/README.md)) |
| `backend` | Express + Prisma + PostgreSQL + Redis REST API for the Foundation ([README](backend/README.md)) |
| `frontend/ui` | Design system (Tailwind, Radix, Framer Motion, charts) |

The project uses a modular MVC-style architecture. Backend modules separate
controllers, services, repositories, DTOs and persistence models. The React
frontend separates route controllers, feature models/API hooks and view
components. See the [architecture guide](docs/architecture/mvc.md).

## Authentication email

With Node 24, run `node scripts/smtp-check.mjs` from the project root to verify SMTP without sending mail. Add `--send-self` only for an approved test to the configured sender. SMTP acceptance does not prove inbox delivery.

Configure SMTP_HOST=smtp.gmail.com, SMTP_PORT=587 and SMTP_SECURE=false for STARTTLS. Use the same bare Gmail address for SMTP_USER and SMTP_FROM and an app password for SMTP_PASS. Restart the API after changing credentials. Never commit real values. Local accounts persist between development sessions. Register once before requesting a reset.

## Folder structure (MVC)

Module-first, with a strict Model–View–Controller split inside every module, sub-feature and
app-wide folder. Full guide: [docs/architecture/mvc.md](docs/architecture/mvc.md).

```text
frontend/src/             React SPA (Vite, React Router, React Query, Tailwind) - see frontend/README.md
    routes/            route table and boundaries
    controllers/       providers/
    services/          api/ auth/ mock/ contexts/ hooks/ utils/
    models/            types/ constants/
    layouts/ assets/styles/
    shared/            {controllers/router, services, models, views/{components,ui,icons}}
    config/  app/marketing/
    features/<module>/[<feature>/]
      controllers/pages/   services/{api,hooks,utils}/   models/{types,schemas,constants}/
      views/{components,assets}/   index.ts
backend/src/             Express API (Prisma, PostgreSQL / Supabase) - see backend/README.md
    app.ts server.ts         pipeline and startup
    config/ database/ prisma/ container/
    routes/ middleware/ validators/ dto/ controllers/   HTTP layer, one folder per module
    services/                business logic, one folder per module
    repositories/            the only code that queries Prisma
    models/ interfaces/ types/ constants/ utils/ helpers/ events/ logs/ seed/ tests/
frontend/design-system/       design-system showcase (Next.js)
frontend/ui/           @wavenexa/ui
shared/                types/ (@wavenexa/types)  config/ (@wavenexa/config)  utils/
backend/prisma/                schema.prisma + migrations (used by backend)
backend/existing-services/              devops-service, knowledge-ingestion (Python) and AI agent stubs
infrastructure/  docs/  scripts/  tests/
```

Modules (web and api): authentication/auth, foundation, dashboard (web), organization, ai-core,
voice-platform, knowledge-platform, workflow, ai-agent-builder, crm, whatsapp, analytics,
notifications, settings, developer. Empty folders hold a `.gitkeep` until code lands.

Imports: the web app uses `@/` for `frontend/src` (`@/shared/views/components`,
`@/features/organization/users`). The API uses package.json subpath imports for anything more than one
level away: `#common/*`, `#config/*`, `#database/*`, `#prisma/*`, `#shared/*`, `#modules/*`.

## Quick local start

Run `npm ci`, then `npm run dev` for Vite and the local API with a persistent local database under `backend/.local-data/`. For configured PostgreSQL, use `npm run dev:backend` with backend/.env and `npm run dev:frontend` with frontend/.env.local (both providers set to api). See each workspace’s .env.example. Run `npm run build`, `npm test`, `npm run test:dashboards`, `npm run lint` (TypeScript checks), `npm run prisma:validate` and `npm run prisma:generate` from the root.

### Persistent local development

With Node 22.12+ run `npm install` and `npm run dev:local-api` from the root. In a second terminal run `npm run dev:web` with both public provider flags set to `api` as shown in `frontend/.env.example`. Register a local account. Check your email for the verification code. The development API uses its own database, automatically applies migrations and reads only SMTP and OAuth provider settings from backend/.env.local and backend/.env. Shell values take precedence. It simulates ElevenLabs to conserve credits. Install Ollama separately for local AI replies.

This single-user mode uses PGlite with pgvector on a loopback socket. Use it only on a trusted machine. Data and local signing keys persist under `backend/.local-data/`. Run one instance per directory. For a disposable database after building, run `node scripts/local-api.mjs --temporary`. Run `npm run audit:routes` with the API online to compare organization requests against OpenAPI.

## Native PostgreSQL setup

Use Node.js 22.12+ and PostgreSQL with pgvector. Create a local database owned by the app role and enable `CREATE EXTENSION IF NOT EXISTS vector;` in that database as an administrator. Redis is optional for single-process development.

1. Run `npm install` at the repository root.
2. Copy each service template only if you have no existing local file. Use `backend/.env.example` and `frontend/.env.example` as templates for each directory's `.env.local`.
3. Set independent JWT, token hash and encryption secrets. Check that DATABASE_URL and DIRECT_URL target your local database. Clear the CA setting for a local non-TLS connection. Existing environment variables take precedence.
4. Run `npm run prisma:generate -w @wavenexa/api`, then `npm run prisma:deploy -w @wavenexa/api` against the local database.
5. In separate terminals run `npm run dev:auth-api` and `npm run dev:web`. Check [database health](http://localhost:4000/api/v1/health/db) and open [the app](http://localhost:3000). Both public provider flags should be `api` for real sessions.

For agent replies install Ollama locally, start its service and run `ollama pull qwen2.5:7b`. Set LLM_PROVIDER to `none` to disable replies. For document extraction install Tesseract and run `python -m pip install -r backend/existing-services/knowledge-ingestion/requirements.txt` in a virtual environment, then `python backend/existing-services/knowledge-ingestion/server.py`. See [knowledge configuration](docs/architecture/knowledge-platform.md).

Run `npm run test:auth-api`, `npm run test:web`, `npm run build:auth-api` and `npm run build:web` before deployment. Configure the public API URL before building the web app.
