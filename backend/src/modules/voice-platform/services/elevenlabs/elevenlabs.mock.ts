/**
 * In-memory ElevenLabs API, served through a `fetch` stand-in: subscription, voices (v2 paging and
 * v1 detail), text-to-speech, streaming, instant cloning (add / edit / delete) and hosted preview
 * samples. Tests script failures with `failNext` and inspect every call in `calls`.
 *
 * Development uses it too: with ELEVENLABS_MOCK=true the ElevenLabs adapter sends every request here
 * instead of the network (no credits used), accepting any key and answering with playable silent MP3
 * of a realistic length (`mockElevenLabsForDevelopment`). It is refused in production.
 *
 * Keys are assembled at runtime so no key-shaped literal sits in the source (secret scanners).
 */
export const TEST_KEY = ['sk', 'test', 'voice', 'dummy', 'placeholder', '0000'].join('_');
export const RESTRICTED_KEY = ['sk', 'test', 'restricted', 'dummy', 'placeholder', '0000'].join('_');
export const PREVIEW_HOST = 'https://storage.googleapis.com/eleven-public-prod/previews';

export interface FakeVoice {
  voice_id: string;
  name: string;
  category: string;
  description?: string | null;
  preview_url?: string | null;
  labels?: Record<string, string>;
}

export interface RecordedCall {
  method: string;
  url: URL;
  path: string;
  apiKey: string | null;
  json: Record<string, any> | null;
  form: FormData | null;
}

interface Failure {
  match: RegExp;
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  /** Throw a network error instead of answering */
  network?: boolean;
}

const MP3_FRAME = Buffer.from([0xff, 0xfb, 0x90, 0x64]);

/** Fake MP3 bytes: 16 bytes per character of text (≈ 1 s of 128 kbps audio per 1,000 characters). */
export const fakeMp3 = (text: string) => Buffer.concat([MP3_FRAME, Buffer.alloc(Math.max(16, text.length * 16), 0x55)]);

/** One silent MPEG-1 Layer III frame, 128 kbps, 44.1 kHz, no padding: 417 bytes, 1152 samples (26.1 ms). */
const SILENT_FRAME = Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(413, 0)]);
const FRAME_SEC = 1152 / 44_100;
/** Typical speaking rate, for a realistic clip length. */
const CHARS_PER_SEC = 15;

/** Playable silent MP3 about as long as `text` takes to say (browsers and players accept it). */
export const silentMp3 = (text: string) => {
  const frames = Math.max(8, Math.ceil(text.length / CHARS_PER_SEC / FRAME_SEC));
  return Buffer.concat(Array.from({ length: frames }, () => SILENT_FRAME));
};

export interface FakeElevenLabsOptions {
  /** Accept any API key (development mock). Tests keep the strict default. */
  acceptAnyKey?: boolean;
  /** `test`: byte patterns tests compare; `silent`: playable silent MP3 (development). */
  audio?: 'test' | 'silent';
  /** Simulated time to the first byte of every response */
  responseDelayMs?: number;
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

export class FakeElevenLabs {
  constructor(private readonly options: FakeElevenLabsOptions = {}) {
    this.responseDelayMs = options.responseDelayMs ?? 0;
  }

  private audioFor(text: string) {
    return this.options.audio === 'silent' ? silentMp3(text) : fakeMp3(text);
  }

  keys = new Set<string>([TEST_KEY]);
  restricted = new Set<string>([RESTRICTED_KEY]);
  subscription: Record<string, unknown> = {
    tier: 'creator',
    character_count: 1200,
    character_limit: 100_000,
    next_character_count_reset_unix: 1_900_000_000,
    can_use_instant_voice_cloning: true,
    can_use_professional_voice_cloning: true,
    voice_limit: 30,
  };
  voices: FakeVoice[] = [
    { voice_id: 'el_rachel', name: 'Rachel', category: 'premade', preview_url: `${PREVIEW_HOST}/rachel.mp3`, labels: { accent: 'american', gender: 'female', age: 'young', descriptive: 'calm', use_case: 'narration' } },
    { voice_id: 'el_george', name: 'George', category: 'premade', preview_url: `${PREVIEW_HOST}/george.mp3`, labels: { accent: 'british', gender: 'male', age: 'middle_aged', descriptive: 'warm', use_case: 'conversational' } },
    { voice_id: 'el_priya', name: 'Priya', category: 'professional', preview_url: null, labels: { accent: 'indian', gender: 'female', age: 'young', language: 'hi', use_case: 'customer_service' } },
  ];
  calls: RecordedCall[] = [];
  /** Chunks a stream is split into, and the delay before each */
  streamChunks = 3;
  streamDelayMs = 0;
  /** Stop sending after the first chunk without closing (idle timeout tests) */
  streamStall = false;
  /** Delay before any response (timeout tests) */
  responseDelayMs = 0;
  private failures: Failure[] = [];
  private seq = 0;

  /** The next call whose path matches answers with this failure (once). */
  failNext(match: RegExp, status: number, body?: unknown, headers?: Record<string, string>) {
    this.failures.push({ match, status, body, headers });
  }

  failNetwork(match: RegExp) {
    this.failures.push({ match, status: 0, network: true });
  }

  reset() {
    this.calls = [];
    this.failures = [];
    this.streamChunks = 3;
    this.streamDelayMs = 0;
    this.streamStall = false;
    this.responseDelayMs = this.options.responseDelayMs ?? 0;
  }

  callsTo(re: RegExp) {
    return this.calls.filter((c) => re.test(`${c.method} ${c.path}`));
  }

  readonly fetch = async (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const method = (init.method ?? 'GET').toUpperCase();
    const headers = new Headers(init.headers);
    const apiKey = headers.get('xi-api-key');
    const body = init.body;
    const call: RecordedCall = {
      method,
      url,
      path: url.pathname,
      apiKey,
      json: typeof body === 'string' ? JSON.parse(body) : null,
      form: body instanceof FormData ? body : null,
    };
    this.calls.push(call);

    if (this.responseDelayMs) await delay(this.responseDelayMs, init.signal);
    if (init.signal?.aborted) throw abortError();

    const failure = this.failures.findIndex((f) => f.match.test(`${method} ${url.pathname}`));
    if (failure >= 0) {
      const f = this.failures.splice(failure, 1)[0]!;
      if (f.network) throw new TypeError('fetch failed');
      return json(f.body ?? { detail: { status: 'error', message: `Scripted failure ${f.status}` } }, f.status, f.headers);
    }

    // Hosted preview samples (no key needed).
    if (url.origin === new URL(PREVIEW_HOST).origin) return new Response(this.audioFor('hosted preview sample'), { headers: { 'content-type': 'audio/mpeg' } });

    if (!apiKey || (!this.options.acceptAnyKey && !this.keys.has(apiKey) && !this.restricted.has(apiKey))) {
      return json({ detail: { status: 'invalid_api_key', message: 'Invalid API key' } }, 401);
    }
    const restricted = this.restricted.has(apiKey);
    const p = url.pathname;

    if (method === 'GET' && p === '/v1/user/subscription') {
      if (restricted) return json({ detail: { status: 'missing_permissions', message: 'The API key is missing the permission user_read.' } }, 401);
      return json(this.subscription);
    }
    if (method === 'GET' && p === '/v2/voices') {
      const size = Number(url.searchParams.get('page_size') ?? 10);
      const start = Number(url.searchParams.get('next_page_token') ?? 0);
      const search = url.searchParams.get('search')?.toLowerCase();
      const all = this.voices.filter((v) => !search || v.name.toLowerCase().includes(search));
      const page = all.slice(start, start + size);
      const more = start + size < all.length;
      return json({ voices: page, has_more: more, next_page_token: more ? String(start + size) : null });
    }
    const voiceMatch = p === '/v1/voices/add' ? null : /^\/v1\/voices\/([^/]+)$/.exec(p);
    if (voiceMatch) {
      const v = this.voices.find((x) => x.voice_id === decodeURIComponent(voiceMatch[1]!));
      if (!v) return json({ detail: { status: 'voice_not_found', message: 'A voice with that id was not found.' } }, 404);
      if (method === 'GET') return json(v);
      if (method === 'DELETE') {
        this.voices = this.voices.filter((x) => x !== v);
        return json({ status: 'ok' });
      }
    }
    const editMatch = /^\/v1\/voices\/([^/]+)\/edit$/.exec(p);
    if (method === 'POST' && editMatch) {
      const v = this.voices.find((x) => x.voice_id === decodeURIComponent(editMatch[1]!));
      if (!v) return json({ detail: { status: 'voice_not_found', message: 'Not found' } }, 404);
      const form = call.form!;
      v.name = String(form.get('name') ?? v.name);
      if (form.has('description')) v.description = String(form.get('description'));
      return json({ status: 'ok' });
    }
    if (method === 'POST' && p === '/v1/voices/add') {
      if (this.subscription.can_use_instant_voice_cloning === false) {
        return json({ detail: { status: 'can_not_use_instant_voice_cloning', message: 'Your subscription does not include instant voice cloning.' } }, 403);
      }
      const form = call.form!;
      const files = form.getAll('files');
      if (!files.length) return json({ detail: [{ msg: 'files: field required' }] }, 422);
      const id = `el_clone_${++this.seq}`;
      let labels: Record<string, string> = {};
      try {
        labels = JSON.parse(String(form.get('labels') ?? '{}'));
      } catch {
        /* none */
      }
      this.voices.push({ voice_id: id, name: String(form.get('name')), category: 'cloned', description: (form.get('description') as string) ?? null, preview_url: null, labels });
      return json({ voice_id: id, requires_verification: false });
    }
    const tts = /^\/v1\/text-to-speech\/([^/]+)(\/stream)?$/.exec(p);
    if (method === 'POST' && tts) {
      const v = this.voices.find((x) => x.voice_id === decodeURIComponent(tts[1]!));
      if (!v) return json({ detail: { status: 'voice_not_found', message: 'A voice with that id was not found.' } }, 404);
      const text = String(call.json?.text ?? '');
      if (!text) return json({ detail: [{ msg: 'text: field required' }] }, 422);
      const audio = this.audioFor(text);
      const hdrs = { 'content-type': 'audio/mpeg', 'request-id': `req_${++this.seq}` };
      if (!tts[2]) return new Response(audio, { headers: hdrs });
      return new Response(this.chunked(audio, init.signal), { headers: hdrs });
    }
    return json({ detail: `No fake route for ${method} ${p}` }, 404);
  };

  private chunked(audio: Buffer, signal?: AbortSignal | null): ReadableStream<Uint8Array> {
    const n = Math.max(1, this.streamChunks);
    const size = Math.ceil(audio.length / n);
    const parts = Array.from({ length: n }, (_, i) => audio.subarray(i * size, (i + 1) * size)).filter((b) => b.length);
    const stall = this.streamStall;
    const wait = this.streamDelayMs;
    let i = 0;
    return new ReadableStream<Uint8Array>({
      async pull(controller) {
        if (signal?.aborted) return controller.error(abortError());
        if (stall && i === 1) return new Promise<void>(() => undefined); // never resolves
        if (wait) await delay(wait);
        if (i >= parts.length) return controller.close();
        controller.enqueue(new Uint8Array(parts[i++]!));
      },
    });
  }
}

const abortError = () => Object.assign(new Error('This operation was aborted'), { name: 'AbortError' });
const delay = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(abortError());
    });
  });

/**
 * The development mock behind ELEVENLABS_MOCK=true: any key works, audio is playable silence, and
 * every response waits `latencyMs` (default 300 ms, about ElevenLabs' time to first byte) so latency
 * work stays realistic. One instance per process keeps cloned voices for the session.
 */
export function mockElevenLabsForDevelopment(latencyMs = 300) {
  return new FakeElevenLabs({ acceptAnyKey: true, audio: 'silent', responseDelayMs: latencyMs });
}
