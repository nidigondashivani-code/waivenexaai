# Dashboard performance and voice agent creation

## Local measurements

The same machine ran the built web app through Vite preview, Chrome headless and the local API with a disposable PGlite database. An authenticated employee had voice creation permission and a department. The browser opened /dashboard/voice/agents with three persisted drafts. These numbers describe that route only. The marketing homepage score in the earlier screenshot is unrelated.

| Browser measurement | Before | After |
|---|---:|---:|
| Desktop navigation start to visible agent text | 783 ms | 665 ms |
| Initial API requests | 8 | 6 |
| First navigation to builder | 109 ms | 107 ms |
| Median of six warm transitions between list and builder | 52 ms | 37 ms |
| Mobile Lighthouse performance | 71 | 79 |
| Mobile largest contentful paint | 3.9 s | 3.4 s |
| Mobile total blocking time | 690 ms | 520 ms |
| Double-click to step 2 URL | unmeasured | 111 ms |

The final double-click generated one POST and no detail GET. The step timing measures acknowledgement and navigation, not completion of voice loading. Each comparison uses one browser run per build. Mobile Lighthouse uses simulated throttling and retains authenticated storage. The 90 goal remains open. Investigate long tasks with a mobile trace before further bundle changes. Vite still reports chunks over 500 kB. Splitting the entry chunk from 338 to 151 kB redistributes code and does not establish a reduction in total transfer.

| Authenticated voice API | Warm samples | Before median ms | After median ms | After max ms |
|---|---:|---:|---:|---:|
| Dashboard | 3 | 36.2 | 35.0 | 35.4 |
| Sectors | 3 | 15.5 | 11.9 | 12.9 |
| Create draft | 9 | 24.4 | 18.2 | 23.0 |
| Draft detail | 9 | 16.4 | 14.1 | 14.7 |
| List with page size 100 | 3 | 17.7 | 15.2 | 17.0 |

Discarded one warmup round. Each subsequent round used a fresh organization and three writes. Small samples include local HTTP overhead. No production latency, large tenant query plan, concurrency, real external speech service, websocket load or other role timings were measured. Differences of a few milliseconds may be noise.

## Causes and changes

- The list requested agents twice and a workspace request returned 403 for this employee. Gate workspaces by permission, paginate at 24, compute totals locally for complete lists and request scoped summary data when necessary. Pickers use projected options. Keep department restrictions on both endpoints.
- The employee overview polled organization data it did not display. Scope personal analytics to organization and user. Defer inactive admin tabs, debounce searches and sidebar preloads, and share plan observation. Restore hinted sessions earlier and separate builder and list chunks. Shared shell changes cover owners and employees. The current role model has no independent Manager dashboard.
- Draft saves reread records and statistics immediately after insert. Build the response from the saved row, skip unchanged knowledge writes and reuse provider lookups. Preserve permission, subscription and audit checks. No external initialization needed moving to a worker in this path.
- Lock submissions, prefetch the next step during save and populate scoped caches on success. On a 20 second timeout check the list before retrying because the server may have committed. The UI lock does not guarantee server idempotency across tabs.
- Cancel obsolete voice reads, stop polling completed calls, defer inactive configuration, stop idle animation frames and remove staggered delays on choices. Preserve live updates. No LiveKit or SIP changes.
- Replace repeated department scans with maps and overlap hourly activity with independent dashboard queries. Use timestamp ranges for local days. Add organization-prefixed indexes for agent name, update order and effective call time. Retain existing connection pooling. Validate index use on representative PostgreSQL data before attributing gains to indexes.

## Verification and rollout

Frontend tests passed 313. Backend regression suites passed 144 tests including department isolation. Backend unit tests passed 309 with one skipped. Both TypeScript checks and the web build passed. The final local smoke check matched 262 client calls against 541 operations and passed authentication, database, dashboard and call checks.

Build the backend and web app first. Run node scripts/local-api.mjs --check and node scripts/local-api.mjs --check --performance from the repository root. For browser checks set BENCH_BROWSER=1, CHROME_PATH to Chrome and BENCH_TOOLS to a node_modules directory containing Lighthouse and puppeteer-core. The harness uses port 4358. The final harness includes assertions for the new endpoints that the original build lacks.

Schedule migration 20261229010000_dashboard_voice_indexes before rolling out the API and then the web build. Ordinary index creation may block writes on large tables. No live database changes or deployment were performed.

## Changed files

This report is docs/dashboard-performance.md.

- backend/prisma/migrations/20261229010000_dashboard_voice_indexes/migration.sql
- scripts/check-dashboard-performance.mjs
- scripts/perf-browser-local.mjs
- backend/docs/openapi.json
- backend/prisma/schema.prisma
- backend/src/controllers/voice/voice-agents.controller.ts
- backend/src/repositories/voice/voice-agents.repository.ts
- backend/src/repositories/voice/voice-reports.repository.ts
- backend/src/routes/voice/voice-agents.routes.ts
- backend/src/services/voice/agent-drafts.service.ts
- backend/src/services/voice/voice-agent-voice.service.ts
- backend/src/services/voice/voice-dashboard.service.ts
- backend/src/services/voice/voice-provider-manager.service.ts
- backend/src/services/voice/voice-sectors.service.ts
- backend/src/tests/e2e/sector-workspace.e2e-spec.ts
- frontend/src/controllers/providers/auth-provider.tsx
- frontend/src/features/dashboard/controllers/pages/dashboard-page.tsx
- frontend/src/features/dashboard/services/api/index.ts
- frontend/src/features/foundation/billing/services/api/index.ts
- frontend/src/features/super-admin/controllers/pages/super-admin-page.tsx
- frontend/src/features/super-admin/services/api/index.ts
- frontend/src/features/support/SupportLauncher.tsx
- frontend/src/features/voice-platform/agents/controllers/pages/agents-page.tsx
- frontend/src/features/voice-platform/agents/services/api/index.ts
- frontend/src/features/voice-platform/agents/views/components/agent-builder.tsx
- frontend/src/features/voice-platform/agents/views/components/builder/form.ts
- frontend/src/features/voice-platform/agents/views/components/builder/steps-behavior.tsx
- frontend/src/features/voice-platform/agents/views/components/builder/steps-identity.tsx
- frontend/src/features/voice-platform/analytics/services/api/index.ts
- frontend/src/features/voice-platform/call-engine/controllers/pages/call-engine-page.tsx
- frontend/src/features/voice-platform/call-engine/services/api/index.ts
- frontend/src/features/voice-platform/cloning/services/api/index.ts
- frontend/src/features/voice-platform/conversation/services/api/index.ts
- frontend/src/features/voice-platform/dashboard/services/api/index.ts
- frontend/src/features/voice-platform/knowledge/controllers/pages/knowledge-page.tsx
- frontend/src/features/voice-platform/knowledge/services/api/index.ts
- frontend/src/features/voice-platform/library/services/api/index.ts
- frontend/src/features/voice-platform/profiles/services/api/index.ts
- frontend/src/features/voice-platform/providers/manager/services/api/index.ts
- frontend/src/features/voice-platform/recordings/services/api/index.ts
- frontend/src/features/voice-platform/sectors/services/api.ts
- frontend/src/features/voice-platform/shared/services/api.ts
- frontend/src/features/voice-platform/shared/views/components/pickers.tsx
- frontend/src/features/voice-platform/voice-changer/services/api/index.ts
- frontend/src/features/voice-platform/voice-changer/views/components/visualizer.tsx
- frontend/src/layouts/dashboard/app-sidebar.tsx
- frontend/src/layouts/dashboard/dashboard-shell.tsx
- frontend/src/main.tsx
- frontend/src/routes/dashboard/voice-agent.tsx
- frontend/src/routes/index.tsx
- frontend/src/services/api/client.ts
- frontend/src/services/contexts/workspace-context.tsx
- frontend/src/shared/services/api.ts
- frontend/src/shared/views/components/page-shell.tsx
- frontend/vite.config.ts
- scripts/local-api.mjs
