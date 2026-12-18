import { StreamableFile } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { RequestContext } from '#common/services/context/request-context.js';
import type { SynthesisOutcome, Caller } from '../services/voice-speech.service.js';
import { keyFromDb } from '../views/views.js';

/** The caller of a voice request: the organization and, for user sessions, the user (API keys have none). */
export const callerOf = (organizationId: string): Caller => ({ organizationId, userId: RequestContext.get()?.userId ?? null });

/** Aborted when the client disconnects before the response is complete. */
export function requestSignal(req: Request, res: Response): AbortSignal {
  const controller = new AbortController();
  req.on('close', () => {
    if (!res.writableEnded) controller.abort();
  });
  return controller.signal;
}

/** Audio body with metering headers. */
export function audioResponse(res: Response, r: SynthesisOutcome): StreamableFile {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Voice-Provider', keyFromDb(r.target.provider.key));
  res.setHeader('X-Voice-Id', r.target.voice.providerVoiceId);
  res.setHeader('X-Voice-Characters', String(r.characters));
  res.setHeader('X-Voice-Latency-Ms', String(Math.round(r.latencyMs)));
  if (r.generationId) res.setHeader('X-Voice-Generation-Id', r.generationId);
  return new StreamableFile(r.audio, { type: r.contentType, length: r.audio.length });
}

const envInt = (key: string, fallback: number) => {
  const n = Number(process.env[key]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

/** Rate limit for synthesis endpoints: VOICE_SYNTHESIS_RATE_LIMIT requests per THROTTLE_TTL_MS per client. */
export const SynthesisThrottle = () =>
  Throttle({
    default: {
      limit: () => envInt('VOICE_SYNTHESIS_RATE_LIMIT', 30),
      ttl: () => envInt('THROTTLE_TTL_MS', 60_000),
    },
  });

/** Rate limit for agent replies (each runs the language model): LLM_RATE_LIMIT requests per THROTTLE_TTL_MS per client. */
export const LlmThrottle = () =>
  Throttle({
    default: {
      limit: () => envInt('LLM_RATE_LIMIT', 20),
      ttl: () => envInt('THROTTLE_TTL_MS', 60_000),
    },
  });
