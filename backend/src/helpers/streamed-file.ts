import type { Response } from 'express';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Logger } from '#app/logs/logger.js';

export interface StreamedFileOptions {
  type?: string;
  disposition?: string;
  length?: number;
}

const logger = new Logger('StreamedFile');

/** A binary response: a buffer or a stream with its content headers. Returned by controllers through `reply`. */
export class StreamedFile {
  constructor(
    private readonly content: Uint8Array | Readable,
    private readonly options: StreamedFileOptions = {},
  ) {
    // An error emitted before `send` attaches its own handling must not end the process.
    if (content instanceof Readable) content.on('error', () => undefined);
  }

  async send(res: Response): Promise<void> {
    const { type = 'application/octet-stream', disposition, length } = this.options;
    const set = (name: string, value: string | number | undefined) => {
      if (value !== undefined && !res.hasHeader(name)) res.setHeader(name, value);
    };
    if (!(this.content instanceof Readable)) {
      set('Content-Type', type);
      set('Content-Disposition', disposition);
      set('Content-Length', this.content.length);
      res.end(this.content);
      return;
    }
    const stream = this.content;
    // Wait for the first bytes, so a file that cannot be opened is still an ordinary HTTP error.
    await firstBytes(stream);
    set('Content-Type', type);
    set('Content-Disposition', disposition);
    set('Content-Length', length);
    // Destroys the source when the client disconnects, and the response when the source fails midway.
    await pipeline(stream, res).catch((err: NodeJS.ErrnoException) => {
      if (err.code !== 'ERR_STREAM_PREMATURE_CLOSE') logger.error(`Stream failed: ${err.message}`, err.stack);
    });
  }
}

function firstBytes(stream: Readable): Promise<void> {
  if (stream.errored) return Promise.reject(stream.errored);
  if (stream.readableLength > 0 || stream.readableEnded) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const settle = (err?: Error) => {
      stream.off('readable', ready).off('end', ready).off('error', settle);
      if (err) reject(err);
      else resolve();
    };
    const ready = () => settle();
    stream.once('readable', ready).once('end', ready).once('error', settle);
  });
}
