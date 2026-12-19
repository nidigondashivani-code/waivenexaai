import type { Response } from 'express';
import { StreamedFile } from './streamed-file.js';

/** Sends a controller's result: JSON for objects, text for other values, bytes for files, nothing for undefined. */
export async function reply(res: Response, status: number, body?: unknown): Promise<void> {
  res.status(status);
  if (body === undefined || body === null) res.send();
  else if (body instanceof StreamedFile) await body.send(res);
  else if (typeof body === 'object') res.json(body);
  else res.send(String(body));
}
