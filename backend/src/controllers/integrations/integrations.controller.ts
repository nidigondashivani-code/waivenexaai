import type { AuthUser } from '#app/types/auth-user.js';
import { pathParam, validatedQuery, currentUser, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { ConnectIntegrationDto, ListIntegrationsQueryDto, StartOAuthDto } from '#app/dto/integrations/integration.dto.js';
import { IntegrationsService } from '#app/services/integrations/integrations.service.js';

const actorOf = (u: AuthUser) => ({ id: u.id, email: u.email ?? null });

export class IntegrationsController {
  constructor(private readonly integrations: IntegrationsService) {}

  /** Provider catalog with this organization’s connection status */
  catalog = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const query = validatedQuery<ListIntegrationsQueryDto>(req);
    return reply(res, 200, await this.integrations.catalog(organizationId, query));
  };

  /** One provider with its connection (secrets masked) */
  get = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const provider = pathParam(req, 'provider');
    return reply(res, 200, await this.integrations.get(organizationId, provider));
  };

  /** Connect (or update) a credential-based provider; credentials are verified live */
  connect = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const user = currentUser(req);
    const provider = pathParam(req, 'provider');
    const dto = validatedBody<ConnectIntegrationDto>(req);
    return reply(res, 200, await this.integrations.connect(organizationId, actorOf(user), provider, dto));
  };

  /** Start the OAuth flow: returns the provider authorization URL to redirect the browser to */
  startOAuth = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const user = currentUser(req);
    const provider = pathParam(req, 'provider');
    const dto = validatedBody<StartOAuthDto>(req);
    return reply(res, 200, await this.integrations.startOAuth(organizationId, actorOf(user), provider, dto));
  };

  /** Verify the stored credentials with a live call (refreshes OAuth tokens) */
  test = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const provider = pathParam(req, 'provider');
    return reply(res, 200, await this.integrations.test(organizationId, provider));
  };

  /** Reconnect: OAuth providers return a new authorization URL, others are re-verified */
  reconnect = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const user = currentUser(req);
    const provider = pathParam(req, 'provider');
    return reply(res, 200, await this.integrations.reconnect(organizationId, actorOf(user), provider));
  };

  /** Disconnect: stored credentials and tokens are wiped */
  disconnect = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const provider = pathParam(req, 'provider');
    return reply(res, 200, await this.integrations.disconnect(organizationId, provider));
  };
}

/**
 * OAuth redirect target registered with each provider: `${API_PUBLIC_URL}/integrations/oauth/<key>/callback`.
 * Public (the browser arrives from the provider); the single-use `state` identifies the organization and user.
 */
export class IntegrationsOAuthCallbackController {
  constructor(private readonly integrations: IntegrationsService) {}

  callback = async (req: Request, res: Response): Promise<void> => {
    const provider = pathParam(req, 'provider');
    const query = req.query as Record<string, unknown>;
    res.redirect(302, await this.integrations.completeOAuth(provider, query));
  };
}
