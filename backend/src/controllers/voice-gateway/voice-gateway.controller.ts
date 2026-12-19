import type { Request, Response } from 'express';
import { Readable } from 'node:stream';
import type { GatewayCall, GatewayReply } from '#app/interfaces/voice-gateway/gateway-provider.interface.js';
import { VoiceGatewayService } from '#app/services/voice-gateway/voice-gateway.service.js';

/**
 * Stateless voice gateway: `/api/v1/voice/gateway/:providerKey/:operation[/:id]`.
 *
 * Public on purpose (no session): callers forward tenant credentials per request in
 * `x-voice-provider-key` / `x-voice-provider-config`. Rate limited by the global throttler.
 * This controller only adapts Express to the framework-free {@link GatewayCall}; every rule lives in
 * {@link VoiceGatewayService}.
 */
export class VoiceGatewayController {
  constructor(private readonly gateway: VoiceGatewayService) {}

  /** Voice gateway (GET voices, GET voices/:id) */
  get = async (req: Request, res: Response): Promise<void> => {
    return this.run(req, res);
  };

  /** Voice gateway (POST test, health, tts, stream, preview, stt, clones) */
  post = async (req: Request, res: Response): Promise<void> => {
    return this.run(req, res);
  };

  /** Voice gateway (DELETE clones/:id) */
  delete = async (req: Request, res: Response): Promise<void> => {
    return this.run(req, res);
  };

  private async run(req: Request, res: Response): Promise<void> {
    send(res, await this.gateway.handle(toCall(req)));
  }
}

/* ------------------------------------------------------------------ Express ↔ gateway */

function toCall(req: Request): GatewayCall {
  const params = req.params as { providerKey?: string; path?: string | string[] };
  const rest = params.path === undefined ? [] : Array.isArray(params.path) ? params.path : params.path.split('/');
  const first = (v: unknown) => (Array.isArray(v) ? v[0] : v);
  return {
    method: req.method,
    segments: [params.providerKey ?? '', ...rest],
    header: (name) => {
      const v = first(req.headers[name.toLowerCase()]);
      return typeof v === 'string' ? v : undefined;
    },
    query: (name) => {
      const v = first((req.query as Record<string, unknown>)[name]);
      return typeof v === 'string' ? v : undefined;
    },
    json: async () => {
      // The global JSON parser may already have read the body.
      if (req.readableEnded) {
        if (req.is('application/json') && req.body !== undefined) return req.body as unknown;
        throw new SyntaxError('Unexpected end of JSON input');
      }
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as string));
      return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    },
    formData: async () => {
      if (req.readableEnded) {
        // A urlencoded body already read by the global parser.
        const form = new FormData();
        for (const [k, v] of Object.entries((req.body ?? {}) as Record<string, unknown>)) {
          for (const item of Array.isArray(v) ? v : [v]) if (typeof item === 'string') form.append(k, item);
        }
        return form;
      }
      const contentType = first(req.headers['content-type']);
      return new globalThis.Request('http://voice-gateway.local/', {
        method: 'POST',
        headers: typeof contentType === 'string' ? { 'content-type': contentType } : {},
        body: Readable.toWeb(req) as ReadableStream<Uint8Array>,
        duplex: 'half',
      } as RequestInit).formData();
    },
  };
}

function send(res: Response, reply: GatewayReply): void {
  res.setHeader('Cache-Control', 'no-store');
  switch (reply.kind) {
    case 'json':
      res.status(reply.status).json(reply.body);
      return;
    case 'audio':
      res.status(200);
      res.setHeader('Content-Type', reply.contentType);
      res.setHeader('X-Voice-Characters', String(reply.characters));
      res.setHeader('X-Voice-Latency-Ms', String(reply.latencyMs));
      res.end(Buffer.from(reply.data));
      return;
    case 'stream': {
      res.status(200);
      res.setHeader('Content-Type', reply.contentType);
      res.setHeader('X-Voice-Latency-Ms', String(reply.latencyMs));
      const body = Readable.fromWeb(reply.stream as Parameters<typeof Readable.fromWeb>[0]);
      // Stop pulling from the vendor when the client goes away.
      res.on('close', () => {
        if (!res.writableFinished) body.destroy();
      });
      body.on('error', () => res.destroy());
      body.pipe(res);
      return;
    }
  }
}
