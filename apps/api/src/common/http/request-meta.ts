import type { Request } from 'express';

export interface RequestMeta {
  ip: string | null;
  userAgent: string | null;
}

export function getRequestMeta(req: Request): RequestMeta {
  const ua = req.headers['user-agent'];
  return {
    ip: (req.ip ?? req.socket?.remoteAddress ?? null)?.slice(0, 64) ?? null,
    userAgent: typeof ua === 'string' ? ua.slice(0, 512) : null,
  };
}
