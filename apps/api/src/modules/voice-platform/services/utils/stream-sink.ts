import type { Request, Response } from 'express';

/**
 * Where streamed audio goes. Decouples the speech service from Express (tests use an in-memory sink).
 */
export interface AudioSink {
  /** Sends status and headers; called once, before the first chunk. */
  start(contentType: string, headers: Record<string, string>): void;
  /** Writes a chunk; resolves when the sink can take more (backpressure). */
  write(chunk: Uint8Array): Promise<void>;
  end(trailers?: Record<string, string>): void;
  /** Ends the response early after a failure mid-stream (headers already sent). */
  destroy(): void;
  readonly started: boolean;
  /** Aborted when the client goes away. */
  readonly signal: AbortSignal;
}

/** AudioSink over an Express response: chunked transfer, no buffering, cancellation on disconnect. */
export function expressSink(req: Request, res: Response): AudioSink {
  const controller = new AbortController();
  const abort = () => {
    if (!res.writableEnded) controller.abort();
  };
  req.on('close', abort);
  res.on('close', abort);
  let started = false;
  return {
    get started() {
      return started;
    },
    signal: controller.signal,
    start(contentType, headers) {
      started = true;
      res.status(200);
      res.setHeader('Content-Type', contentType);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Accel-Buffering', 'no');
      res.setHeader('Trailer', 'X-Voice-Bytes, X-Voice-Status');
      for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
      res.flushHeaders();
    },
    write(chunk) {
      return new Promise<void>((resolve) => {
        if (res.writableEnded || controller.signal.aborted) return resolve();
        if (res.write(chunk)) resolve();
        else res.once('drain', resolve);
      });
    },
    end(trailers) {
      if (res.writableEnded) return;
      if (trailers) res.addTrailers(trailers);
      res.end();
    },
    destroy() {
      if (!res.writableEnded) res.destroy();
    },
  };
}
