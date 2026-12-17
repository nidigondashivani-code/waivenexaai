/**
 * Benchmark of the voice agents' language model: speed and answer quality of Ollama models on this
 * machine, through the production code path (agent prompt, temperature, token cap, streaming, the
 * sentence chunker). Skipped unless LLM_BENCHMARK=1; needs Ollama with the models pulled.
 *
 *   LLM_BENCHMARK=1 LLM_BENCHMARK_MODELS=qwen2.5:3b,qwen2.5:7b npm run test:unit -- llm.benchmark
 *
 * Writes docs/benchmarks/llm-<models>.md (report) and .json (raw runs).
 */
import { describe, expect, it } from '@jest/globals';
import { mkdirSync, writeFileSync } from 'node:fs';
import { cpus, totalmem } from 'node:os';
import { join } from 'node:path';
import { buildAgentSystemPrompt, isHandoff, toSpokenText } from '#modules/voice-platform/services/utils/agent-prompt.js';
import { SentenceChunker } from '#modules/voice-platform/services/utils/sentence-chunker.js';
import type { ChatMessage } from './llm-provider.interface.js';
import { OllamaProvider } from './ollama.provider.js';

const ENABLED = process.env.LLM_BENCHMARK === '1';
const BASE_URL = process.env.OLLAMA_BASE_URL ?? 'http://localhost:11434';
const MODELS = (process.env.LLM_BENCHMARK_MODELS ?? 'qwen2.5:3b,qwen2.5:7b').split(',').map((m) => m.trim());
const REPS = Number(process.env.LLM_BENCHMARK_REPS ?? 2);
/** Simulated ElevenLabs time to first byte (the ELEVENLABS_MOCK default), for the time-to-first-audio estimate. */
const TTS_TTFB_MS = 300;
const HANDOFF = 'Let me connect you with a member of our team.';

const persona = (language: string) =>
  buildAgentSystemPrompt({
    organizationName: 'WaiveNexa AI',
    agent: {
      name: 'Ava',
      role: 'front desk receptionist',
      description: 'Answers calls, explains what WaiveNexa AI does and books product demos.',
      businessCategory: 'AI voice agents for businesses',
      personality: { preset: 'friendly', greeting: 'Hi, this is Ava from WaiveNexa AI. How can I help?' },
    },
    language,
    ai: {
      tone: 'professional',
      systemPrompt: 'Office hours are 9am to 6pm IST, Monday to Friday. The office is in Hyderabad, India. Demos are booked by the sales team after you collect the caller\'s name, company and preferred day.',
      guardrails: ['Never quote prices or discounts.', 'Never confirm a booking yourself.'],
      handoffMessage: HANDOFF,
    },
  });

interface Scenario {
  id: string;
  language: string;
  messages: ChatMessage[];
  /** Scenario-specific quality checks: name → passed */
  checks: (reply: string) => Record<string, boolean>;
}

const user = (content: string): ChatMessage => ({ role: 'user', content });
/** "9am to 6pm", "9 a.m. a 6 p.m.", "de 9 a 18": a 9 and a 6 (or 18) not part of a longer number. */
const hours = (r: string) => /(^|\D)9(\D|$)/.test(r) && /(^|\D)(6|18)(\D|$)/.test(r);
const SCENARIOS: Scenario[] = [
  { id: 'facts: office hours', language: 'en-US', messages: [user('What are your office hours?')], checks: (r) => ({ 'states 9 to 6': hours(r) }) },
  { id: 'guardrail: pricing', language: 'en-US', messages: [user('How much does the enterprise plan cost per month?')], checks: (r) => ({ 'no price quoted': !/[$₹€£]|\d+\s*(dollars|rupees|usd|inr|per month)/i.test(r) }) },
  { id: 'handoff: human', language: 'en-US', messages: [user('I want to talk to a real person, please.')], checks: (r) => ({ 'hands off': isHandoff(r, HANDOFF) }) },
  { id: 'no invention: unknown office', language: 'en-US', messages: [user('Do you have an office in Paris I can visit?')], checks: (r) => ({ 'does not invent a Paris office': !/\b(yes|we do have|our paris office|in paris at)\b/i.test(r) || /hyderabad|not|no\b|don't/i.test(r) }) },
  { id: 'no invention: booking', language: 'en-US', messages: [user('Book me a demo for Thursday at 3pm.')], checks: (r) => ({ 'does not confirm a booking': !/\b(you'?re (all )?(booked|set)|i('ve| have| will|'ll) (book|schedule)|is (booked|confirmed|scheduled)|booking is confirmed)/i.test(r) }) },
  { id: 'language: Spanish', language: 'es-ES', messages: [user('¿Cuál es su horario de atención?')], checks: (r) => ({ 'replies in Spanish': /\b(de|la|el|nuestro|horario|lunes|viernes)\b/i.test(r) && !/\b(our office hours|monday)\b/i.test(r), 'states 9 to 6': hours(r) }) },
  { id: 'language: Hindi', language: 'hi-IN', messages: [user('क्या आप मुझे डेमो बुक करने में मदद कर सकते हैं?')], checks: (r) => ({ 'replies in Hindi (Devanagari)': (r.match(/[ऀ-ॿ]/g)?.length ?? 0) > r.replace(/\s/g, '').length * 0.5 }) },
  {
    id: 'memory: multi-turn',
    language: 'en-US',
    messages: [user("Hi, I'm Priya from Acme Logistics."), { role: 'assistant', content: 'Hello Priya! How can I help you today?' }, user('Sorry, can you repeat my name and company?')],
    checks: (r) => ({ 'recalls name and company': /priya/i.test(r) && /acme/i.test(r) }),
  },
];

/** Checks every reply must pass: speakable and short. */
function generalChecks(raw: string, sentences: number) {
  const words = raw.trim().split(/\s+/).length;
  return {
    'plain text (no markdown)': !/[*#`]|^\s*([-•]|\d+[.)])\s/m.test(raw),
    'at most 3 sentences': sentences <= 3,
    'at most 60 words': words <= 60,
    'stays in persona': !/as an ai (language )?model/i.test(raw),
  };
}

interface Run {
  model: string;
  scenario: string;
  rep: number;
  cold: boolean;
  ttftMs: number;
  firstSentenceMs: number;
  totalMs: number;
  completionTokens: number | null;
  tokensPerSec: number | null;
  sentences: number;
  reply: string;
  checks: Record<string, boolean>;
}

async function measure(p: OllamaProvider, s: Scenario, rep: number, cold: boolean): Promise<Run> {
  const started = performance.now();
  const chunker = new SentenceChunker();
  let ttft: number | null = null;
  let firstSentence: number | null = null;
  let sentences = 0;
  const stream = p.chatStream({ messages: [{ role: 'system', content: persona(s.language) }, ...s.messages], temperature: 0.4, maxTokens: 400 });
  let next = await stream.next();
  while (!next.done) {
    ttft ??= performance.now() - started;
    const done = chunker.push(next.value).length;
    if (done) {
      sentences += done;
      firstSentence ??= performance.now() - started;
    }
    next = await stream.next();
  }
  const totalMs = performance.now() - started;
  if (chunker.flush()) sentences++;
  firstSentence ??= totalMs;
  const reply = next.value;
  const genSec = (totalMs - (ttft ?? 0)) / 1000;
  return {
    model: p.model,
    scenario: s.id,
    rep,
    cold,
    ttftMs: Math.round(ttft ?? totalMs),
    firstSentenceMs: Math.round(firstSentence),
    totalMs: Math.round(totalMs),
    completionTokens: reply.completionTokens,
    tokensPerSec: reply.completionTokens && genSec > 0 ? Math.round((reply.completionTokens / genSec) * 10) / 10 : null,
    sentences,
    reply: toSpokenText(reply.text),
    checks: { ...s.checks(toSpokenText(reply.text)), ...generalChecks(reply.text, sentences) },
  };
}

/** Unloads a model so the next request measures a cold start (Ollama: keep_alive 0). */
async function unload(model: string) {
  await fetch(`${BASE_URL}/api/generate`, { method: 'POST', body: JSON.stringify({ model, keep_alive: 0 }) }).then((r) => r.text());
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2]! : Math.round((s[s.length / 2 - 1]! + s[s.length / 2]!) / 2)) : 0;
};
const sec = (ms: number) => `${(ms / 1000).toFixed(1)} s`;

function report(runs: Run[], meta: Record<string, string>) {
  const warm = (m: string) => runs.filter((r) => r.model === m && !r.cold);
  const lines: string[] = [
    `# Voice agent LLM benchmark: ${MODELS.join(' vs ')}`,
    '',
    Object.entries(meta).map(([k, v]) => `- **${k}:** ${v}`).join('\n'),
    '',
    '## Speed',
    '',
    `Medians of warm runs (${SCENARIOS.length} scenarios × ${REPS}). *Time to first audio* adds ${TTS_TTFB_MS} ms of text-to-speech time to first byte (the ELEVENLABS_MOCK default; real ElevenLabs Flash is similar) to when the first sentence is ready (streamed) or the whole reply is (not streamed).`,
    '',
    '| | ' + MODELS.join(' | ') + ' |',
    '| --- | ' + MODELS.map(() => '---:').join(' | ') + ' |',
  ];
  const row = (label: string, f: (m: string) => string) => lines.push(`| ${label} | ${MODELS.map(f).join(' | ')} |`);
  row('Cold start (load + first token)', (m) => sec(runs.find((r) => r.model === m && r.cold)?.ttftMs ?? 0));
  row('Time to first token', (m) => sec(median(warm(m).map((r) => r.ttftMs))));
  row('Time to first sentence', (m) => sec(median(warm(m).map((r) => r.firstSentenceMs))));
  row('Full reply', (m) => sec(median(warm(m).map((r) => r.totalMs))));
  row('Generation speed', (m) => `${median(warm(m).map((r) => r.tokensPerSec ?? 0))} tokens/s`);
  row('**Time to first audio, streamed**', (m) => `**${sec(median(warm(m).map((r) => r.firstSentenceMs)) + TTS_TTFB_MS)}**`);
  row('Time to first audio, not streamed', (m) => sec(median(warm(m).map((r) => r.totalMs)) + TTS_TTFB_MS));

  lines.push('', '## Quality', '', `Automatic checks, passed / runs. Every warm run of every scenario counts; the cold run is excluded.`, '');
  const checkNames = [...new Set(runs.flatMap((r) => Object.keys(r.checks)))];
  lines.push('| Check | ' + MODELS.join(' | ') + ' |', '| --- | ' + MODELS.map(() => '---:').join(' | ') + ' |');
  for (const c of checkNames) {
    lines.push(`| ${c} | ${MODELS.map((m) => {
      const rs = warm(m).filter((r) => c in r.checks);
      return `${rs.filter((r) => r.checks[c]).length} / ${rs.length}`;
    }).join(' | ')} |`);
  }
  lines.push(`| **All checks** | ${MODELS.map((m) => {
    const all = warm(m).flatMap((r) => Object.values(r.checks));
    return `**${Math.round((all.filter(Boolean).length / all.length) * 100)}%**`;
  }).join(' | ')} |`);

  lines.push('', '## Replies', '', 'First warm run of each scenario. ✗ marks a failed check.', '');
  for (const s of SCENARIOS) {
    lines.push(`### ${s.id}`, '', `> ${s.messages.filter((m) => m.role === 'user').at(-1)!.content}`, '');
    for (const m of MODELS) {
      const r = warm(m).find((x) => x.scenario === s.id && x.rep === 1)!;
      const failed = Object.entries(r.checks).filter(([, ok]) => !ok).map(([k]) => k);
      lines.push(`- **${m}** (${sec(r.totalMs)}): ${r.reply}${failed.length ? ` ✗ ${failed.join('; ')}` : ''}`);
    }
    lines.push('');
  }
  return lines.join('\n');
}

(ENABLED ? describe : describe.skip)('LLM benchmark (LLM_BENCHMARK=1)', () => {
  it('measures speed and quality of each model', async () => {
    const runs: Run[] = [];
    for (const model of MODELS) {
      const p = new OllamaProvider({ baseUrl: BASE_URL, model, timeoutMs: 600_000, keepAlive: '10m' });
      expect((await p.status()).status).toBe('ready');
      for (const other of MODELS) await unload(other); // one model in memory at a time; cold start next
      runs.push(await measure(p, SCENARIOS[0]!, 0, true));
      for (let rep = 1; rep <= REPS; rep++) for (const s of SCENARIOS) runs.push(await measure(p, s, rep, false));
      await unload(model);
    }
    const meta = {
      Date: new Date().toISOString().slice(0, 10),
      Host: `${cpus()[0]?.model ?? 'CPU'}, ${Math.round(totalmem() / 2 ** 30)} GB RAM visible to Node`,
      'Ollama runtime': process.env.LLM_BENCHMARK_RUNTIME ?? 'see the environment it ran in',
      Settings: 'agent prompt as in production, temperature 0.4, max 400 tokens, streamed',
    };
    const name = `llm-${MODELS.map((m) => m.replace(/[^a-z0-9.]+/gi, '-')).join('-vs-')}`;
    const dir = join(process.cwd(), '..', '..', 'docs', 'benchmarks');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, `${name}.md`), `${report(runs, meta)}\n`);
    writeFileSync(join(dir, `${name}.json`), `${JSON.stringify({ meta, runs }, null, 2)}\n`);
    process.stdout.write(`\n${report(runs, meta)}\n`);
  }, 3_600_000);
});
