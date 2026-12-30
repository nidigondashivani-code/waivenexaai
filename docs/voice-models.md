# GAVOX AI voice model implementation and local verification

## What changed

New drafts store modelConfig inside the existing personality JSON. The server supplies Llama 3.1 8B initially. Step 3 edits the primary model, optional fallback, temperature, context and token cap. Agent instructions feed the system prompt. Language, knowledge and memory remain in steps 4 through 6. Old records without modelConfig retain the legacy provider until an explicit model is selected. Review legacy agents before relying on registry limits for all traffic. Legacy requests still use the previous inference and credit path.

Voice models use the existing Ollama adapter and isolated local endpoint. The support chatbot's Ollama Cloud settings remain independent. Neither creating a draft nor loading the form pulls weights or runs inference. The test button checks inventory, with a ten-second server cache. Installed means listed by Ollama, not benchmarked. A missing primary may be saved for later provisioning. A disabled primary must be changed before it can be used. The UI suggests Qwen for multilingual knowledge work. It does not switch automatically based on customer language.

The existing agent retrieval path uses the organization's attached knowledge sources and department. The conversation memory switch now governs both retrieval context and chat history. The caller supplies the last turns, so maintain a separate history per customer session. There is no new durable customer memory. Grounding instructions reduce hallucinations but do not guarantee factual accuracy.

Super Admin has a collapsible dashboard section for model enablement and allowed plan keys. Organization details include per-model switches and optional daily attempt caps. Both levels must allow the model. Existing organization credits and call access checks remain in place. Admin changes are recorded in voice_policy_audit. The registry reads the current subscription plan key. Usage reports cover the current UTC day. Attempt logs contain model, organization, agent, timing, status, token counts and fallback flags without prompt or reply text. Health and loaded memory come from Ollama tags and ps. Monitor host utilization separately. Active slots are per API process. The application does not define a separate Manager role. Existing voice permissions and department visibility remain applicable.

Conversation Intelligence offers an on-demand DeepSeek review for completed, authorized agent transcripts up to 12,000 characters. It uses the existing redaction path and returns a validated draft summary, intent, lead interest and outcome for human review. The transcript is sent to the configured inference server. No automatic lead or CRM decision is made. Reviews run asynchronously from the UI after the call, without a durable job queue. The HTTP request remains open during review.

## Hardware and model checks

Local machine on 2026-12-30 had an Intel Core i5-6500T, four logical CPUs, 15.93 GiB total RAM, 5.27 GiB free, Intel HD Graphics 530 reporting 1 GiB adapter memory, and 166.6 GiB free on C. No NVIDIA runtime, Docker CLI, local Ollama service or downloaded models were detected. CPU-only development with one small model at a time is appropriate after freeing memory. The reported adapter memory does not establish usable dedicated VRAM. Do not budget from download size alone. Context cache, runtime overhead, Whisper, Kokoro and OS memory need additional headroom.

| Model | Registry download | License checks |
|---|---:|---|
| [Llama 3.1 8B](https://ollama.com/library/llama3.1:8b) | 4.9 GB | Review the [Llama 3.1 Community License](https://www.llama.com/llama3_1/license/), attribution including Built with Llama, acceptable use and additional commercial terms before rollout. |
| [DeepSeek R1 7B](https://ollama.com/library/deepseek-r1:7b) | 4.7 GB | MIT terms and the [Qwen-derived model notices](https://github.com/deepseek-ai/DeepSeek-R1#6-license) apply. Preserve applicable notices. |
| [Qwen 2.5 14B](https://ollama.com/library/qwen2.5:14b) | 9.0 GB | Apache 2.0. Preserve applicable licenses and notices. |

Combined download is approximately 18.6 GB. No weights were downloaded and no new subscription was purchased. Verify exact artifacts and terms again before deployment.

## Deployment

1. Apply backend/prisma/migrations/20261230010000_voice_models using the normal Prisma deploy process and regenerate the Prisma client before starting the updated backend. Four new tables use row-level security following the project owner connection convention. Migrations were exercised on isolated PGlite only. Existing running local servers were left intact and require restart or replacement to serve the updated backend. Temporary databases reset on restart.
2. Configure LLM_PROVIDER=ollama and OLLAMA_BASE_URL on the backend to point at a trusted internal Ollama endpoint. When the latter is ollama.com, the voice path uses localhost and keeps the cloud key exclusively in the support client. Run inference separately from Vercel. Restrict private network access to the application and authorized operators. Do not publish port 11434 to the internet. The gateway must allow GET /api/tags and GET /api/ps and POST /api/chat. Model administration remains operator-only.
3. Existing Compose defines an internal inference service, storage, CPU and memory limits and health checks. Its pull job now requires the model-setup profile. Several existing full-stack deployment files including the gateway Dockerfile are absent in this checkout. A standalone loopback stack is available for a host-based API. Pin the approved OLLAMA_IMAGE digest before production. Example operator commands after resource and license approval follow.

```sh
docker compose -f infrastructure/compose/ollama.local.yaml up -d
docker compose -f infrastructure/compose/ollama.local.yaml exec ollama-qwen ollama pull llama3.1:8b
```

For an NVIDIA host append -f infrastructure/compose/ollama.gpu.yaml before up. Increase OLLAMA_MEMORY as required by measured usage. For native installations, run only the pulls appropriate to the host.

```sh
ollama pull llama3.1:8b
ollama pull deepseek-r1:7b
ollama pull qwen2.5:14b
node scripts/benchmark-voice-models.mjs
node scripts/benchmark-voice-models.mjs --generate
```

The optional generate run measures first visible text and total time sequentially in English, Hindi and Marathi and unloads between models. Review the sample replies with native speakers. Use a warm-up request before routing traffic, with OLLAMA_KEEP_ALIVE controlling retention. VOICE_LLM_CONCURRENCY defaults to one per process. Keep one loaded model on constrained hardware. VOICE_LLM_RETRIES=1 permits one retry on connection failure if there is no fallback. A configured fallback replaces the retry and runs only before any visible output. Every reservation counts against its own limit. Set LLM_TIMEOUT_MS for the measured deployment. No throughput SLA has been established.

## Voice testing

The existing ElevenLabs workflow remains the default. For an isolated local preview with an already provisioned private speech stack set these variables on the API server.

```ini
VOICE_LOCAL_AUDIO=true
WHISPER_URL=http://127.0.0.1:8000
WHISPER_MODEL=whisper-1
KOKORO_URL=http://127.0.0.1:8880
```

Use private origins reachable from the API process. Supply LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET server-side only and rotate any previously shared secret. The embedded launcher accepts the speech settings with --live-voice. The local adapters expect multipart POST /v1/audio/transcriptions returning JSON text and POST /v1/audio/speech returning MP3. Configure the actual deployed Whisper model ID. No Whisper or Kokoro server was installed. LiveKit previews are process-local and need sticky routing or a single instance. Use a saved agent with a voice profile, open Testing, start a live test and explicitly enable the microphone. The UI limits a microphone turn to 29 seconds. Audio is buffered in memory, transcribed per turn and spoken sentence by sentence. Interrupt is manual. No automatic barge-in or SIP calling was tested.

[Whisper language definitions](https://github.com/openai/whisper/blob/main/whisper/tokenizer.py) include English, Hindi and Marathi. [Kokoro voice inventory](https://huggingface.co/hexgrad/Kokoro-82M/blob/main/VOICES.md) lists English and Hindi voices. The local path uses af_heart and hf_alpha and explicitly rejects Marathi. No end-to-end language, pronunciation, customer audio or telephone quality claim is made.

## Measurements

Same local disposable database harness and authenticated employee, three measured rounds after warm-up. There were nine writes and detail reads and three samples for other endpoints. Small local differences are inconclusive. The final browser run also checked model persistence.

| Median HTTP ms | Before | Final browser run |
|---|---:|---:|
| Dashboard | 44.8 | 41.7 |
| Sectors | 14.6 | 14.3 |
| Create draft | 20.5 | 20.6 |
| Agent detail | 16.3 | 17.7 |
| Agent list | 17.6 | 19.7 |

A separate API-only rerun measured 20.9 ms median creation. Chrome reached the employee agent list in 877 ms, with 44 ms median for six warm transitions and 127 ms to step two. Double-click issued one POST and no immediate detail GET. Lighthouse mobile was 82, with 3.5 s LCP and 320 ms blocking. Across three runs scores ranged from 65 to 82. No new pre-change browser baseline was captured. Prior measurements in dashboard-performance.md used an older version. No production or concurrent model performance claims.

Both TypeScript checks and the web build passed, with large chunk warnings. 313 frontend tests and 48 focused backend tests passed. The earlier viewer speech assertion was updated for the existing voice:read permission with a separate denied-user check. The employee drawer test now fills the required initial password. No production permission was relaxed. The browser test confirmed Llama as the initial selection and Qwen persisted after saving and reloading. The API harness validated malformed values, cross-organization policy isolation, cancellation, a rejected concurrent request, the daily limit, failed fallback accounting and audit rows. Unit tests cover split reasoning tags. The provider tests use isolated test fixtures. All three real model probes returned unreachable. Successful cross-model inference, factual accuracy, effective resource use under generation, actual customer voice, SIP and private speech services remain unverified. Compose files passed YAML parsing only.

For reproduction use node scripts/local-api.mjs --check --performance with CHECK_MODELS=1 and optionally BENCH_BROWSER=1, BENCH_TOOLS and CHROME_PATH as documented in dashboard-performance.md.

## Files changed for this work

The list includes shared files that already contained local LiveKit or OpenAPI work before this task. Other prior UI and playback changes are excluded.

- backend/docs/openapi.json
- backend/prisma/migrations/20261230010000_voice_models/migration.sql
- backend/prisma/schema.prisma
- backend/src/container/services.ts
- backend/src/controllers/platform/super-admin.controller.ts
- backend/src/controllers/voice/voice-agents.controller.ts
- backend/src/controllers/voice/voice-history.controller.ts
- backend/src/dto/voice/agent-draft.ts
- backend/src/helpers/voice/views.ts
- backend/src/routes/api/index.ts
- backend/src/routes/index.ts
- backend/src/routes/platform/super-admin.routes.ts
- backend/src/routes/voice/voice-agents.routes.ts
- backend/src/routes/voice/voice-history.routes.ts
- backend/src/services/ai/llm/llm.service.ts
- backend/src/services/ai/llm/llm-provider.interface.ts
- backend/src/services/ai/llm/ollama.provider.ts
- backend/src/services/ai/llm/voice-models.ts
- backend/src/services/voice/agent-drafts.service.ts
- backend/src/services/voice/live-preview.ts
- backend/src/services/voice/local-audio.ts
- backend/src/services/voice/voice-agent-brain.service.ts
- backend/src/tests/e2e/voice.e2e-spec.ts
- backend/src/tests/support/fake-prisma.ts
- backend/src/tests/unit/services/ai/llm/ollama.provider.spec.ts
- docs/voice-models.md
- frontend/src/features/super-admin/controllers/pages/model-access.tsx
- frontend/src/features/super-admin/controllers/pages/super-admin-page.tsx
- frontend/src/features/voice-platform/agents/services/use-live-preview.ts
- frontend/src/features/voice-platform/agents/views/components/builder/model-settings.tsx
- frontend/src/features/voice-platform/agents/views/components/builder/steps-identity.tsx
- frontend/src/features/voice-platform/agents/views/components/builder/test-chat.tsx
- frontend/src/features/voice-platform/conversation/views/components/conversation-detail.tsx
- frontend/src/features/voice-platform/shared/models/types/index.ts
- frontend/tests/employee-department.test.tsx
- infrastructure/compose/compose.yaml
- infrastructure/compose/ollama.gpu.yaml
- infrastructure/compose/ollama.local.yaml
- scripts/benchmark-voice-models.mjs
- scripts/check-dashboard-performance.mjs
- scripts/check-voice-models.mjs
- scripts/local-api.mjs
- scripts/perf-browser-local.mjs
