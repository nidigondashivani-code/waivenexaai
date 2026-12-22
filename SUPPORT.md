# GAVOX AI Assistant

## Deployment

1. Use the existing Express API and Prisma PostgreSQL connection. Set DATABASE_URL and DIRECT_URL on the backend. Keep JWT_ACCESS_SECRET, TOKEN_HASH_SECRET and DATA_ENCRYPTION_KEY in backend secrets. Preserve the encryption key across deploys and backups. Changing it without re-encrypting existing rows makes tickets unreadable.
2. From the repository root run `npm.cmd run db:migrate:deploy -w @wavenexa/api` against the intended database after reviewing pending migrations. The SupportTicket table has row-level security enabled. Use the backend table owner for access and keep public API access disabled.
3. Set LLM_PROVIDER=ollama, OLLAMA_BASE_URL=https://ollama.com, OLLAMA_API_KEY and OLLAMA_MODEL in backend/.env or backend deployment secrets. Use an account with inference credits for the selected model. Only the exact HTTPS origin receives a bearer token. The chat endpoint is /api/chat. The existing LLM_RATE_LIMIT, and LLM_TIMEOUT_MS control provider behavior. The assistant also caps concurrency at four per process, model calls at 30 per minute per rate-limit store and output at 320 tokens. Use shared rate-limit storage for multiple replicas.
4. Configure SMTP_HOST, SMTP_PORT, SMTP_SECURE, SMTP_USER, SMTP_PASS and SMTP_FROM. A failed receipt leaves the ticket open and reports email unavailability. Verify SMTP with a controlled inbox in staging.
5. Set VITE_AUTH_PROVIDER=api, VITE_DATA_SOURCE=api and VITE_API_URL to the API base including /api/v1. Configure FRONTEND_URL for the frontend origin. Forward streaming POST responses without buffering. Deploy the API before the frontend.
6. Check the assistant on the homepage and in an authorized dashboard. Use the existing platform super admin console to review Support tickets. Test non-English answers against the chosen model before release.

## Operation and privacy

- The API uses keyword-ranked retrieval over reviewed product and troubleshooting articles in backend/src/services/support. Update these when features, destinations or sales contacts change. Catalog replies use the subscription service directly. Only approved links are rendered.
- Ollama Cloud receives questions with common private identifiers redacted, bounded sanitized conversation turns, permission guidance and retrieved public articles. Keep confidential text out of chat. Automated redaction can miss free-form identifiers. Ticket forms, tenant records and screenshots are excluded from inference. It has no tools to query customer records or take actions. Model output and secret detection are heuristic. Keep credentials server-side and avoid logging request bodies.
- Conversation state is held in tab memory. The encrypted continuation expires after 30 minutes and binds member context to identity, session, organization and permissions. Zero AI retention disables continuation. Minimize preserves the open conversation. Closing or clearing discards it. No persistent transcript archive is created.
- Ticket submission is separate and requires confirmation. Names, email, subject, description and optional PNG are encrypted. Screenshots are limited to 1 MiB and 16 megapixels. Users must redact sensitive content. No OCR or malware scanning is performed. Tickets persist until removed under your support retention policy.
- Only SUPER_ADMIN can read or update tickets across organizations. The current membership schema has no Manager role. Manager responsibilities use actual granted permissions. The public assistant provides general guidance only.
- When the model is unavailable, the assistant uses localized greetings, login and OTP guidance, translated catalog labels and English articles for other topics. A live multilingual model is needed for conversational translations.

## Verification

Run `node scripts/check-dialogue.mjs` after building to verify 51 guide and follow-up cases with simulated provider unavailability. These assertions do not assess the quality of live model output.

After building, run `node scripts/check-ollama.mjs` for offline checks. Add `--live` to check the configured model and send one synthetic support question to the cloud account. Model listing alone does not verify inference access. HTTP 402 indicates an account usage or payment restriction. Support guides remain available and the client backs off for one minute. The AI availability indicator requires a successful recent inference.

Run `npm.cmd run build` before `node scripts/local-api.mjs --check --support --browser`. This uses temporary PGlite, simulated model and mail services, and local Chrome on Windows. Omit --browser for API checks alone. Run `npm.cmd run lint`, `npm.cmd run test:auth-api` and `npm.cmd run test:web` for repository checks.
