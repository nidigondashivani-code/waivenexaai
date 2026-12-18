# WaiveNexa AI restructuring and verification

The working tree was clean before the move. The [file inventory](restructure-files.csv) lists the original and current paths of the project files, including files modified during a move. The report and inventory are the two additional review artifacts.

## Structure

| Original | Current | Responsibility |
| --- | --- | --- |
| apps/web | frontend | Vite React application |
| apps/web/src/modules | frontend/src/features | Feature pages, hooks, services and components |
| apps/web/src/controllers/routes | frontend/src/routes | Router, boundaries and dynamic routes |
| apps/web/src/views | frontend/src/layouts and frontend/src/assets | Layouts, styles and assets |
| apps/design-system | frontend/design-system | Next.js showcase |
| packages/ui | frontend/ui | Reusable UI |
| apps/api | backend | NestJS modules, controllers, services, guards and tests |
| prisma | backend/prisma | Schema and unchanged migrations |
| services | backend/existing-services | Independently deployed services and existing agent code |
| packages/config, types, utils | shared/config, types, utils | Common configuration and contracts |

The existing dashboard shell and feature modules still serve all four roles. Role-specific presentation follows the existing account and membership definitions. The API enforces its existing guards. The obsolete pnpm workspace file and an unused empty packages/shared placeholder were removed. No package versions or database records were changed.

## Run from the root

Use Node 24 as in CI. Verification here used Node 26 and npm 11. The npm lockfile is authoritative.

| Command | Purpose |
| --- | --- |
| npm ci | Install workspace dependencies |
| npm run dev | Build Nest, then run Vite on port 3000 and the API on port 4000 with a disposable in-memory database |
| npm run dev:frontend | Vite alone, mock mode by default |
| npm run dev:backend | Nest watch mode, requires backend/.env and prepared PostgreSQL |
| npm run build | Build the backend and frontend |
| npm run build:frontend / npm run build:backend | Individual production builds |
| npm run build:ds | Build the separate design-system showcase |
| npm run prisma:validate / npm run prisma:generate | Validate the schema or generate the client |
| npm test | Frontend and backend tests |
| npm run test:dashboards | Four-role mock dashboard suite |
| npm test -w @wavenexa/devops-service | Existing DevOps service tests |
| npm run lint | Workspace TypeScript checks |
| npm run check:local | Temporary database, protected API and route checks |

For a standalone frontend connecting to Nest, use frontend/.env.local with VITE_AUTH_PROVIDER and VITE_DATA_SOURCE both set to api. Leave VITE_API_URL unset for the local proxy or set the public API base including /api/v1. Configure secrets only on the backend. For the combined local command, register a test user and read its verification code in the development terminal. Data and sessions expire when that process stops. No existing database was used for verification.

## Repairs and checks

- Updated workspace paths, imports, Tailwind source scanning, TypeScript configuration, Prisma output, test runners, scripts, documentation and deployment paths. The web image now serves Vite output with the existing unprivileged Nginx image and falls back to index.html for direct SPA routes. The showcase uses the same local fonts as the application.
- Restored organization-scoped API calls and membership permissions. Direct dashboard URLs check menu permissions before rendering restricted content. Fixed account changes, logout and tenant cache isolation, mock session revocation, expired mock profile handling and role-test setup.
- Verified both app builds, the showcase build, Prisma validation and client generation. Checked the npm dependency tree and performed an offline dry run after correcting the lockfile placement of Next.js. The initial npm ci skipped that package, so a follow-up install restored it.
- 260 frontend tests passed. All 332 mock dashboard cases passed across Super Admin, Organization Admin, Manager and Employee. Two timeouts under simultaneous build and test load cleared on rerun. The dashboard harness now waits for the shell and settled requests.
- 481 backend tests passed. The opt-in LLM benchmark was skipped. All 68 DevOps service tests passed. Workspace TypeScript checks passed individually.
- The embedded database check matched 249 organization-scoped client calls against 384 documented API operations. This verifies method and path coverage for those calls. It does not exercise every operation.
- Through the Vite proxy, verified database health, unauthenticated rejection, registration, email verification, organization creation, login, refresh, profile, organization users and logout using a disposable database.
- In Chrome, verified an organization-admin demo login, protected Users deep link, Teams sidebar navigation, refresh, history back and forward, and sign-out. The browser run preceded the final change to static light-theme initialization and head-managed JSON-LD. The automated tests and builds were repeated afterward. The browser console was not rechecked after that change.
- Development Compose configuration parsed successfully. Container images and Kubernetes deployments were not run. External PostgreSQL, OAuth providers, other live integrations, every form and all responsive breakpoints were not independently tested. Vite warned about chunks above 500 kB.
