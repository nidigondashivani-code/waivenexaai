import { describe, expect, it, jest } from '@jest/globals';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { AgentListQueryDto } from '#modules/voice-platform/models/dto/agent-voice.dto.js';
import { LibraryQueryDto } from '#modules/voice-platform/models/dto/library.dto.js';
import { VoiceListQueryDto } from '#modules/voice-platform/models/dto/list.dto.js';
import { ProfileListQueryDto } from '#modules/voice-platform/models/dto/profile.dto.js';
import { VoiceProviderError } from '../exceptions/voice-provider.error.js';
import { voiceSettingsErrors } from '#modules/voice-platform/controllers/validators/voice.validators.js';
import { bytesPerSecond, contentTypeOf, estimateCost, estimateDurationSec } from './audio.js';
import { validateEnv } from '#config/env.validation.js';
import { silentMp3 } from '../elevenlabs/elevenlabs.mock.js';
import { withRetry } from './retry.js';
import { applyPronunciation, chunkText, normalizeText } from './text.js';
import { buildAgentSystemPrompt, isHandoff, languageName, toSpokenText } from './agent-prompt.js';
import { SentenceChunker } from './sentence-chunker.js';
import { agentStats, agentView, type AgentRow } from '#modules/voice-platform/views/views.js';

describe('chunkText', () => {
  it('keeps short text whole', () => {
    expect(chunkText('Hello world.', 100)).toEqual(['Hello world.']);
    expect(chunkText('   ', 100)).toEqual([]);
  });

  it('splits long text at sentence boundaries within the limit and loses nothing', () => {
    const sentences = Array.from({ length: 60 }, (_, i) => `This is sentence number ${i + 1} of the long text.`);
    const text = sentences.join(' ');
    const chunks = chunkText(text, 500);
    expect(chunks.length).toBeGreaterThan(4);
    for (const c of chunks) {
      expect(c.length).toBeLessThanOrEqual(500);
      expect(c).toMatch(/\.$/);
    }
    expect(chunks.join(' ')).toBe(text);
  });

  it('prefers paragraphs, falls back to clauses / words, and splits a single huge word', () => {
    expect(chunkText(`${'a'.repeat(30)}\n\n${'b'.repeat(30)}`, 40)).toEqual(['a'.repeat(30), 'b'.repeat(30)]);
    expect(chunkText('one two three four five six seven', 15).every((c) => c.length <= 15)).toBe(true);
    expect(chunkText('x'.repeat(25), 10)).toEqual(['x'.repeat(10), 'x'.repeat(10), 'x'.repeat(5)]);
  });
});

describe('text preparation', () => {
  it('normalizes whitespace and strips control characters', () => {
    expect(normalizeText('  Hi\u0007  there\r\n\n\n\nfriend  ')).toBe('Hi there\n\nfriend');
  });

  it('applies alias rules (case-insensitive by default) and phonemes only when supported', () => {
    const rules = [
      { id: '1', term: 'WaiveNexa', replacement: 'wave nexa', type: 'alias' as const, alphabet: null, caseSensitive: false },
      { id: '2', term: 'GIF', replacement: 'dʒɪf', type: 'phoneme' as const, alphabet: 'ipa' as const, caseSensitive: true },
    ];
    expect(applyPronunciation('Welcome to waivenexa. A GIF.', rules)).toBe('Welcome to wave nexa. A GIF.');
    expect(applyPronunciation('A GIF', rules, { phonemes: true })).toBe('A <phoneme alphabet="ipa" ph="dʒɪf">GIF</phoneme>');
  });
});

describe('audio estimates', () => {
  it('derives content types, bitrates, durations and cost', () => {
    expect(contentTypeOf('mp3_44100_128')).toBe('audio/mpeg');
    expect(contentTypeOf('pcm_16000')).toBe('audio/pcm');
    expect(bytesPerSecond('mp3_44100_128')).toBe(16_000);
    expect(bytesPerSecond('pcm_24000')).toBe(48_000);
    expect(bytesPerSecond('ulaw_8000')).toBe(8000);
    expect(estimateDurationSec(32_000, 'mp3_44100_128')).toBe(2);
    expect(estimateDurationSec(1000, 'weird')).toBe(0);
    expect(estimateCost(2500, 0.18)).toBe(0.45);
  });
});

describe('withRetry', () => {
  const sleep = jest.fn(async (_ms: number) => undefined);

  it('retries transient failures with backoff, honouring Retry-After', async () => {
    sleep.mockClear();
    const onRetry = jest.fn();
    let n = 0;
    const r = await withRetry(
      async () => {
        n++;
        if (n === 1) throw new VoiceProviderError('RATE_LIMITED', 'slow down', 429, 429, 2);
        if (n === 2) throw new VoiceProviderError('PROVIDER_UNAVAILABLE', 'down', 503);
        return 'ok';
      },
      { retries: 3, sleep, onRetry },
    );
    expect(r).toEqual({ value: 'ok', retries: 2 });
    expect(sleep.mock.calls[0]![0]).toBe(2000);
    expect(sleep.mock.calls[1]![0]).toBeGreaterThanOrEqual(600);
    expect(onRetry).toHaveBeenCalledTimes(2);
  });

  it('does not retry permanent failures and gives up after the retry budget', async () => {
    let n = 0;
    await expect(withRetry(async () => { n++; throw new VoiceProviderError('INVALID_CREDENTIALS', 'bad key', 401); }, { retries: 3, sleep })).rejects.toMatchObject({ code: 'INVALID_CREDENTIALS' });
    expect(n).toBe(1);
    n = 0;
    await expect(withRetry(async () => { n++; throw new VoiceProviderError('TIMEOUT', 'slow', 504); }, { retries: 2, sleep })).rejects.toMatchObject({ code: 'TIMEOUT' });
    expect(n).toBe(3);
  });

  it('turns unknown errors into PROVIDER_ERROR', async () => {
    await expect(withRetry(async () => { throw new Error('boom'); }, { retries: 2, sleep })).rejects.toMatchObject({ code: 'PROVIDER_ERROR' });
  });
});

describe('voice settings validation', () => {
  const full = { pitch: 0, speed: 1, stability: 0.5, similarity: 0.75, style: 0, volume: 0.9, pauseMs: 0, emotion: 'neutral', speakerBoost: true };

  it('accepts complete and partial settings in range', () => {
    expect(voiceSettingsErrors(full, false)).toEqual([]);
    expect(voiceSettingsErrors({ stability: 0.2 }, true)).toEqual([]);
    expect(voiceSettingsErrors(undefined, true)).toEqual([]);
  });

  it('rejects out-of-range values, wrong types, unknown keys and missing fields', () => {
    expect(voiceSettingsErrors({ ...full, stability: 2 }, false)).toEqual(['settings.stability must be a number from 0 to 1']);
    expect(voiceSettingsErrors({ speakerBoost: 'yes' }, true)).toEqual(['settings.speakerBoost must be a boolean']);
    expect(voiceSettingsErrors({ apiKey: 'x' }, true)).toEqual(['settings.apiKey is not a voice setting']);
    expect(voiceSettingsErrors({ stability: 0.5 }, false).length).toBeGreaterThan(5);
    expect(voiceSettingsErrors([], true)).toEqual(['settings must be an object']);
  });
});

describe('agent views', () => {
  const row = {
    id: 'a1', organizationId: 'o1', departmentId: null, voiceProfileId: null, workflowId: 'w1', name: 'Ava', description: '', avatar: {},
    role: '', template: 'custom', businessCategory: '', personality: { greeting: 'Hi' }, languages: {}, knowledge: null, memory: {},
    workflowConfig: { afterHours: 'ai', escalation: { enabled: true } }, deployment: {}, tests: [], status: 'DRAFT', wizardStep: 1, version: 0,
    publishedAt: null, createdById: null, createdAt: new Date('2026-01-01T00:00:00Z'), updatedAt: new Date('2026-01-02T00:00:00Z'),
  } as unknown as AgentRow;

  it('computes call statistics from status / sentiment buckets', () => {
    expect(agentStats([], 0)).toEqual({ callsToday: 0, totalCalls: 0, avgDurationSec: 0, successRate: 0, csat: 0 });
    const stats = agentStats(
      [
        { status: 'COMPLETED', sentiment: 'POSITIVE', count: 3, durationSec: 300 },
        { status: 'MISSED', sentiment: null, count: 1, durationSec: 0 },
        { status: 'QUEUED', sentiment: null, count: 2, durationSec: 0 },
      ],
      4,
    );
    expect(stats).toEqual({ callsToday: 4, totalCalls: 6, avgDurationSec: 75, successRate: 0.75, csat: 4.8 });
  });

  it('completes partially configured JSON columns with defaults', () => {
    const view = agentView(row, { department: null, voiceProfile: null, knowledgeSourceIds: [], stats: agentStats([], 0), createdBy: null });
    expect(view).toMatchObject({
      personality: { preset: 'friendly', greeting: 'Hi', instructions: '', traits: [] },
      languages: { primary: 'en-US', secondary: [], autoDetect: false, translation: false },
      knowledge: { sourceIds: [], faqs: false, websiteUrl: null },
      memory: { conversation: true, retentionDays: 30 },
      workflow: { workflowId: 'w1', afterHours: 'ai', escalation: { enabled: true, keywords: [], target: '' }, transferRules: [], actions: [] },
      deployment: { channels: [], phoneNumber: null, websiteDomain: null },
      publishedAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    });
  });
});

describe('voice list queries', () => {
  const check = (dto: new () => object, pageSize: string) => validateSync(plainToInstance(dto, { pageSize })).map((e) => e.property);

  // Subclasses matter: class-validator once kept the standard 100 limit below the class that raised it.
  it.each([VoiceListQueryDto, LibraryQueryDto, ProfileListQueryDto, AgentListQueryDto])('%p allows picker-sized pages (up to 500)', (dto) => {
    expect(check(dto, '500')).toEqual([]);
    expect(check(dto, '101')).toEqual([]);
    expect(check(dto, '501')).toEqual(['pageSize']);
    expect(check(dto, '0')).toEqual(['pageSize']);
    expect((plainToInstance(dto, {}) as { pageSize: number }).pageSize).toBe(25);
  });

  it('leaves the standard limit of 100 everywhere else', () => {
    expect(check(PaginationQueryDto, '100')).toEqual([]);
    expect(check(PaginationQueryDto, '101')).toEqual(['pageSize']);
  });
});

describe('agent brain prompt', () => {
  const input = {
    organizationName: 'Acme',
    agent: { name: 'Ava', role: 'Front desk receptionist', description: 'Answers calls for the clinic.', businessCategory: 'Healthcare', personality: { preset: 'friendly', traits: ['patient'], greeting: 'Hi, this is Ava.', instructions: 'Never give medical advice.' } },
    language: 'es-MX',
    ai: { tone: 'empathetic', systemPrompt: 'We are open 9 to 5.', guardrails: ['Do not share patient data'], handoffMessage: 'Let me connect you with our team.' },
  };

  it('describes the agent, the organization defaults and spoken-reply rules', () => {
    const prompt = buildAgentSystemPrompt(input);
    for (const part of ['You are Ava, Front desk receptionist, an AI voice agent for Acme.', 'warm, upbeat and approachable; patient', 'Overall tone: empathetic', 'Never give medical advice.', 'We are open 9 to 5.', '- Do not share patient data', 'Reply in Mexican Spanish', 'reply exactly: "Let me connect you with our team."']) {
      expect(prompt).toContain(part);
    }
    const bare = buildAgentSystemPrompt({ ...input, agent: { ...input.agent, role: '', description: '', businessCategory: '', personality: {} }, ai: { ...input.ai, systemPrompt: '', guardrails: [] } });
    expect(bare).toContain('You are Ava, an AI voice agent for Acme.');
    expect(bare).not.toContain('Rules you must always follow');
    expect(bare).not.toContain('Organization guidelines');
  });

  it('makes replies speakable and recognizes the handoff', () => {
    expect(toSpokenText('## Sure!\n**Your** order: [track it](https://x.y/z)\n- ships `today`\n1. call us https://acme.test')).toBe('Sure! Your order: track it ships today call us');
    expect(isHandoff('Let me connect you with our team', 'Let me connect you with our team.')).toBe(true);
    expect(isHandoff('Let me check that for you.', 'Let me connect you with our team.')).toBe(false);
    // What qwen2.5:7b actually answered in a live run:
    expect(isHandoff("I'm sorry, but I can't provide pricing information. Let me connect you with our team.", 'Let me connect you with our team.')).toBe(true);
    expect(isHandoff('Let me connect you with our team, or I can book a demo now.', 'Let me connect you with our team.')).toBe(false);
    expect(languageName('not a tag!')).toBe('not a tag!');
  });
});

describe('ElevenLabs development mock', () => {
  it('produces whole silent MP3 frames, longer for longer text', () => {
    const short = silentMp3('Hi');
    const long = silentMp3('x'.repeat(300)); // ~20 s at 15 characters per second
    expect([...short.subarray(0, 4)]).toEqual([0xff, 0xfb, 0x90, 0x64]);
    expect(short.length % 417).toBe(0);
    expect(estimateDurationSec(long.length, 'mp3_44100_128')).toBeCloseTo(20, 0);
  });

  it('is refused in production', () => {
    const base = { DATABASE_URL: 'postgresql://u:p@localhost:5432/db', JWT_ACCESS_SECRET: 'x'.repeat(40), TOKEN_HASH_SECRET: 'y'.repeat(40), DATA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'), ELEVENLABS_MOCK: 'true' };
    expect(() => validateEnv({ ...base, NODE_ENV: 'production' })).toThrow(/ELEVENLABS_MOCK/);
    expect(validateEnv({ ...base, NODE_ENV: 'development' }).ELEVENLABS_MOCK).toBe(true);
  });
});

describe('SentenceChunker', () => {
  const run = (deltas: string[], min?: number) => {
    const c = new SentenceChunker(min);
    const out = deltas.flatMap((d) => c.push(d));
    const rest = c.flush();
    return rest ? [...out, rest] : out;
  };

  it('emits sentences as soon as they are complete, across token boundaries', () => {
    const c = new SentenceChunker();
    expect(c.push('Thanks for calling WaiveNexa')).toEqual([]);
    expect(c.push(' AI today.')).toEqual([]); // the space after the period has not arrived yet
    expect(c.push(' How can')).toEqual(['Thanks for calling WaiveNexa AI today.']);
    expect(c.push(' I help you?')).toEqual([]);
    expect(c.flush()).toBe('How can I help you?');
  });

  it('keeps abbreviations, initials and decimals inside a sentence', () => {
    expect(run(['Dr. Smith sees patients on Monday. ', 'The fee is 3.5 percent, e.g. for card payments. ', 'Ask J. Doe.'])).toEqual([
      'Dr. Smith sees patients on Monday.',
      'The fee is 3.5 percent, e.g. for card payments.',
      'Ask J. Doe.',
    ]);
  });

  it('joins fragments shorter than the minimum with the next sentence', () => {
    expect(run(['Sure! ', 'Your order ships tomorrow morning. ', 'Thanks!'])).toEqual(['Sure! Your order ships tomorrow morning.', 'Thanks!']);
  });

  it('splits CJK text at full-width punctuation, and cuts run-ons at a comma', () => {
    expect(run(['您好，欢迎致电。我们的营业时间是早上九点到晚上六点。请问有什么可以帮您？'], 4)).toEqual(['您好，欢迎致电。', '我们的营业时间是早上九点到晚上六点。', '请问有什么可以帮您？']);
    const long = `${'word '.repeat(30)}and then, ${'more '.repeat(30)}`;
    const pieces = run([long]);
    expect(pieces.length).toBeGreaterThan(1);
    expect(pieces[0]!.endsWith('and then,')).toBe(true);
    expect(pieces.join(' ').replace(/\s+/g, ' ')).toBe(long.trim().replace(/\s+/g, ' '));
  });
});
