import { z } from 'zod';
import { voiceError } from '#modules/voice-platform/services/exceptions/voice-http.exception.js';

const SIMULATION = z.strictObject({
  kind: z.enum(['voice', 'conversation', 'stress']),
  concurrency: z.union([z.literal(10), z.literal(50), z.literal(100)]).optional(),
});

export type SimulationOptions = z.infer<typeof SIMULATION>;

/** Body of `POST voice/agents/:id/test`; 400 VALIDATION_FAILED otherwise. */
export function parseSimulation(raw: unknown): SimulationOptions {
  const parsed = SIMULATION.safeParse(raw);
  if (!parsed.success) throw voiceError(400, 'VALIDATION_FAILED', 'Invalid simulation options.');
  return parsed.data;
}
