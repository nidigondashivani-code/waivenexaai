import { Injectable, Logger, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from '../../common/context/request-context.js';

/**
 * One log line per Voice Platform request: method, route, status, duration, organization, actor and
 * the characters synthesized. Never logs bodies, text, audio or headers (keys travel in none of them,
 * but text may be personal data).
 */
@Injectable()
export class VoiceRequestLoggerMiddleware implements NestMiddleware {
  private readonly logger = new Logger('VoiceRequest');

  use(req: Request, res: Response, next: NextFunction) {
    const started = process.hrtime.bigint();
    let logged = false;
    const log = (event: 'finish' | 'close') => {
      if (logged) return;
      logged = true;
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      const ctx = RequestContext.get();
      const path = req.originalUrl.split('?')[0];
      const actor = ctx?.userId ? `user=${ctx.userId}` : ctx?.apiKeyId ? `apikey=${ctx.apiKeyId}` : 'anonymous';
      const chars = res.getHeader('x-voice-characters');
      const aborted = event === 'close' && !res.writableFinished;
      const line = `${req.method} ${path} ${aborted ? 'aborted' : res.statusCode} ${ms.toFixed(0)}ms ${actor}${chars ? ` chars=${String(chars)}` : ''} req=${req.id ?? '-'}`;
      if (res.statusCode >= 500) this.logger.error(line);
      else if (res.statusCode >= 400 || aborted) this.logger.warn(line);
      else this.logger.log(line);
    };
    res.once('finish', () => log('finish'));
    res.once('close', () => log('close'));
    next();
  }
}
