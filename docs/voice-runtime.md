# GAVOX local voice development

Windows 10 Pro 22H2 x64, i5-6500T with four cores, Intel HD 530, 15.93 GiB RAM. Initially 5.23 GiB RAM and 166.44 GiB disk free. The machine had no Ollama, Docker or NVIDIA GPU. No Docker, SIP, cloud deployment or paid subscription was added.

## Start locally

Use separate PowerShell terminals at the repository root. Ollama 0.40.26 is installed under the current Windows account. The [official installer](https://ollama.com/download/windows) matched its release SHA-256 and had a valid Ollama Inc. signature. Verify with `ollama --version`, `ollama list` and `curl.exe http://localhost:11434/api/tags`. Run `ollama serve` only if the Windows application is stopped.

User environment variables configure the [Ollama runtime](https://docs.ollama.com/faq). The voice development API uses loopback independently of cloud chatbot settings.

```dotenv
OLLAMA_HOST=127.0.0.1:11434
OLLAMA_NO_CLOUD=1
OLLAMA_MAX_LOADED_MODELS=1
OLLAMA_NUM_PARALLEL=1
OLLAMA_KEEP_ALIVE=2m
OLLAMA_CONTEXT_LENGTH=2048
```

Start the single Whisper server if needed.

```powershell
$d="$env:LOCALAPPDATA\GavoxRuntime"
& "$d\whisper\Release\whisper-server.exe" -m "$d\ggml-base.bin" --host 127.0.0.1 --port 8178 --inference-path /v1/audio/transcriptions -t 2 -l auto -ng
```

After building the backend and frontend, start the API. The embedded database, encryption keys and randomly generated test login stay inside ignored `backend/.local-data/voice-dev`. Read `maya-login.txt` privately. Keep this folder local. The dedicated owner has access only to the test organization. The development setup grants the three lightweight models a daily limit of 100 requests each in that organization. Normal membership, subscription and credit checks still apply.

```powershell
$env:PORT='4002'
$env:FRONTEND_URL='http://127.0.0.1:3001'
node scripts/local-api.mjs --dev-models --live-voice --maya
```

Start the frontend preview and sign in at [Voice Agents](http://127.0.0.1:3001/dashboard/voice/agents).

```powershell
node --input-type=module -e "import {preview} from 'vite';await preview({configFile:false,root:'frontend',preview:{host:'127.0.0.1',port:3001,strictPort:true,proxy:{'/api/v1':{target:'http://localhost:4002',changeOrigin:true}}}})"
```

Maya is an English Customer Support draft with the requested instructions, 0.3 temperature, 96 output tokens, 2048 context, two CPU threads and conversation history. Development conversation generation is capped at 128 tokens and analysis at 192. Creation succeeded with Ollama offline (HTTP 201, 122 ms server time). The draft persisted across an API restart. Runtime health uses cached tags and resident-model lists. Saving a model never pulls weights.

## Measured voice results

Authenticated text streaming on the local API used Llama 3.2 3B. Timings include the local HTTP round trip. The first turn loaded the model. Qwen was downloading during this test. The audio column comes from a separate successful synthetic input run and measures local transcription through completion of the text reply, excluding recording and network capture.

| Prompt | First streamed text | Full text | Whisper plus full text |
|---|---:|---:|---:|
| Hello, who are you? | 11.903 s | 14.072 s | 10.109 s |
| What is your name? | 1.079 s | 4.601 s | 7.707 s |
| My name is Rahul. | 1.050 s | 3.879 s | 6.744 s |
| What is my name? | 1.044 s | 2.022 s | 4.789 s |
| How can you help me? | 0.858 s | 5.956 s | 8.434 s |

Both runs identified Maya and recalled Rahul from prior turns. With DeepSeek still missing, a temporary primary selection fell back to Llama (HTTP 200, 2825 ms model latency). The original Llama configuration was restored. The cold response is too slow for interactive voice on this CPU.

Whisper.cpp b5907 with multilingual base, CPU only, verified release and model checksums. Direct synthetic English took 2.66 s. Synthetic Hindi (6.39 s) and Marathi (3.41 s) were inaccurate. Explicit language hints did not fix these samples. Retest with native speakers. No Marathi synthesis is verified. Kokoro was deferred to conserve memory and avoid a second synthesis stack.

LiveKit authentication, short-lived token generation, room creation and the in-process RTC agent worked. This architecture joins the server participant directly and uses no separate agent dispatch worker. Chrome received nonzero audio energy from a replay of the fixture. Earlier trials lost audio or returned silence. A repeat with a virtual microphone delivered all five English phrases correctly (2.67–2.73 s for Whisper each). The diagnostic split prerecorded audio into utterances and submitted transcripts to the authenticated Maya endpoint. The app now rejects Whisper's silence marker. Physical microphone capture, audible speaker output and synthesized replies still require verification.

ElevenLabs rejected the previously available identifier. No usable local secret or enabled voice profile was available. The protected preview returned HTTP 409 LIVE_VOICE. Store a real secret privately as `ELEVENLABS_API_KEY` in `backend/.env.local`, restart the embedded API, connect ElevenLabs under Voice Providers, sync voices, create an enabled profile and select it on Maya. Confirm the account has sufficient included credits before synthesis. Open Maya's live test, allow microphone access and repeat the five prompts. Rotate the previously shared LiveKit secret and update server credentials before further use.

## Runtime verification

The final Ollama list and tags endpoint showed exactly three Q4_K_M weights. One cold short greeting per model was streamed sequentially by `node scripts/install-dev-models.mjs`. The script pulls missing lightweight models only. Each test verified the resident model and unloaded it before moving on. The two-minute idle unload also worked independently. CPU is whole-machine utilization averaged across the test, and free memory was sampled every 500 ms.

| Installed model | Disk | First text | Total | Average CPU | Minimum free RAM |
|---|---:|---:|---:|---:|---:|
| llama3.2:3b | 2.0 GB | 6.761 s | 8.276 s | 53% | 3561 MiB |
| qwen2.5:3b | 1.9 GB | 6.657 s | 7.995 s | 58% | 3838 MiB |
| deepseek-r1:1.5b | 1.1 GB | 3.419 s | 4.020 s | 45% | 4664 MiB |

Qwen generated awkward Hindi and Marathi. DeepSeek exhausted both 96 and 192 tokens without visible text on the default chat path. Development uses its direct-answer template and structured output for analysis. The first application review incorrectly inferred sales interest. A longer instruction exhausted the budget. The final shorter prompt returned a valid review in 2.489 s warm, with unknown sales interest and a resolved outcome, but the summary omitted the password reset. Use human review. The larger production configurations remain unchanged.

## Dashboard comparison

Local Windows Chrome, built Vite preview, embedded PostgreSQL via PGlite, authenticated employee, Voice Agents route. Same test harness and local machine. The final run enabled development models with no active downloads or inference. The browser check uses the installed Puppeteer and Lighthouse via BENCH_TOOLS, CHROME_PATH, BENCH_BROWSER=1 and CHECK_MODELS=1. Run `node scripts/local-api.mjs --check --performance --dev-models` for this configuration.

| Measurement | Before | After |
|---|---:|---:|
| Cold agents page | 829 ms | 653 ms |
| Warm navigation median, 6 samples | 50 ms | 41.5 ms |
| Create click to step two | 167 ms | 160 ms |
| Dashboard API median, 3 samples | 47.8 ms | 35.8 ms |
| Sectors API median, 3 samples | 18.2 ms | 14.2 ms |
| Create API median, 9 samples | 28.4 ms | 19.9 ms |
| Detail API median, 9 samples | 21.1 ms | 15.7 ms |
| List API median, 3 samples | 27.5 ms | 18.6 ms |
| Lighthouse performance | 73 | 95 |
| Largest contentful paint | 3.5 s | 1.9 s |
| Total blocking time | 700 ms | 200 ms |

One browser audit per condition cannot isolate the effect of installation from cache or CPU variation. These are local test results only. Both runs produced one creation POST and no redundant detail request on double submission. Reload persistence, organization isolation, denied models, quotas, cancellation and fallback checks passed. Frontend type checking, production build and 313 frontend tests passed. The build warned about chunks above 500 kB, including the lazy LiveKit client. The focused backend suite passed 50 tests.

## Implementation files

- `backend/prisma/migrations/20261230020000_local_voice_models/migration.sql` registers the small models.
- `backend/src/services/ai/llm/` contains changes in `voice-models.ts`, `llm.service.ts`, `ollama.provider.ts` and `llm-provider.interface.ts`.
- `backend/src/services/voice/` contains changes in `voice-agent-brain.service.ts`, `live-preview.ts` and `local-audio.ts`. Also updated `backend/src/controllers/voice/voice-agents.controller.ts` and added `backend/src/tests/unit/services/voice/local-audio.spec.ts`.
- Under `frontend/src/features/voice-platform/agents/`, updated `services/use-live-preview.ts`, `views/components/builder/model-settings.tsx` and `views/components/builder/test-chat.tsx`.
- Under `scripts/`, provisioning and verification use `install-dev-models.mjs`, `local-api.mjs`, `local-maya.mjs`, `check-live-transport.mjs`, `benchmark-voice-models.mjs`, `check-voice-models.mjs` and `perf-browser-local.mjs`.

## Production planning

Keep development weights separate from production. Review the [Qwen 2.5 3B Research License](https://ollama.com/library/qwen2.5:3b) before any commercial use. As a starting point for testing a single quantized 14B model, provision a separate inference host with 32–64 GiB RAM, a 24 GiB GPU and NVMe storage. Load-test realistic concurrency and context lengths before sizing production. Larger models require separate approval. These commands were prepared only.

```powershell
ollama pull llama3.1:8b
ollama pull deepseek-r1:7b
ollama pull qwen2.5:14b
```
