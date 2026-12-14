# WaiveNexa AI

Monorepo for the WaiveNexa AI platform. The **Foundation Platform** is the enterprise core every module reuses:
organizations, workspaces, users, departments, teams, roles and permissions, API keys, webhooks, integrations,
notifications, activity and audit logs, storage, billing, security and settings. Business modules (Voice AI, WhatsApp AI,
CRM, agents, workflows, analytics…) must build on it and never re-implement auth, users, permissions, settings or organizations.

| Package | What |
| --- | --- |
| `apps/web` (`@wavenexa/web`) | Next.js app: marketing site, sign-in, and the Foundation dashboard ([README](apps/web/README.md)) |
| `services/authentication-service` | NestJS + Prisma + PostgreSQL + Redis REST API for the Foundation ([README](services/authentication-service/README.md)) |
| `packages/ui-components` | Design system (Tailwind, Radix, Framer Motion, charts) |
| `packages/shared-types` | API contracts used by both the web app and the API (types only) |
| `configs/typescript/base.json` | Compiler strictness every package's `tsconfig.json` extends |

## Local development

```bash
npm install
docker compose -f docker/docker-compose.auth.yml up -d      # Postgres :5433, Redis :6380
cp services/authentication-service/.env.example services/authentication-service/.env
npm run prisma:migrate -w @wavenexa/authentication-service
npm run dev:auth-api                                         # http://localhost:4000/api/v1 (docs: /docs)
cp apps/web/.env.example apps/web/.env.local
npm run dev:web                                              # http://localhost:3000
```

Checks, for the whole repo: `npm run typecheck`, `npm run lint`, `npm run test`, `npm run build`, or all four with `npm run check`.
Per package: `npm run test:web`, `npm run test:auth-api`, `npm run build:web` and so on (see `package.json`).

## Docker (full stack)

```bash
cp .env.docker.example .env.docker        # set POSTGRES_PASSWORD, JWT_ACCESS_SECRET, TOKEN_HASH_SECRET, DATA_ENCRYPTION_KEY
docker compose --env-file .env.docker up -d --build
```

This starts Postgres, Redis, a one-shot migration job, the API (`:4000`, uploads in the `storage-data` volume) and the web
app (`:3000`, Next.js standalone). `NEXT_PUBLIC_API_URL` is baked into the web image at build time from `API_PUBLIC_URL`.
