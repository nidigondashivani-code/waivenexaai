import { currentUser, pathParam } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { SessionService } from '#app/services/auth/session.service.js';
import { RefreshCookieService } from '#app/services/auth/refresh-cookie.service.js';

export class SessionsController {
  constructor(
    private readonly sessions: SessionService,
    private readonly cookie: RefreshCookieService,
  ) {}

  /** List my active sessions (current one flagged) */
  list = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, { sessions: await this.sessions.listActive(user.id, user.sessionId) });
  };

  /** Revoke all my sessions except the current one */
  revokeOthers = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    return reply(res, 200, { revokedCount: await this.sessions.revokeAll(user.id, 'REVOKE_OTHERS', user.sessionId) });
  };

  /** Revoke one of my sessions */
  revoke = async (req: Request, res: Response): Promise<void> => {
    const user = currentUser(req);
    const id = pathParam(req, 'id');
    await this.sessions.revokeOwn(user.id, id);
    const current = id === user.sessionId;
    if (current) this.cookie.clear(res);
    return reply(res, 200, { success: true, current });
  };
}
