import { StreamedFile } from '#app/helpers/streamed-file.js';
import type { Request, Response } from 'express';
import { RequestContext } from '#app/utils/request-context.js';
import type { SynthesisOutcome, Caller } from '#app/services/voice/voice-speech.service.js';
import { keyFromDb } from './views.js';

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
export function audioResponse(res: Response, r: SynthesisOutcome): StreamedFile {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Voice-Provider', keyFromDb(r.target.provider.key));
  res.setHeader('X-Voice-Id', r.target.voice.providerVoiceId);
  res.setHeader('X-Voice-Characters', String(r.characters));
  res.setHeader('X-Voice-Latency-Ms', String(Math.round(r.latencyMs)));
  if (r.generationId) res.setHeader('X-Voice-Generation-Id', r.generationId);
  return new StreamedFile(r.audio, { type: r.contentType, length: r.audio.length });
}
