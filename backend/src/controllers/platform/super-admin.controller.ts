import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { PaginationQueryDto } from '#app/dto/common/pagination.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type { SuperAdminService } from '#app/services/platform/super-admin.service.js';

import type { VoiceModels } from '#app/services/ai/llm/voice-models.js';
export class SuperAdminController {
  constructor(
    private readonly admin: SuperAdminService,
    private readonly platform: PlatformService,
    private readonly models: VoiceModels,
  ) {}

  listModels = async (req: Request, res: Response) => {
    const org = req.query.organizationId;
    if (org !== undefined && (typeof org !== 'string' || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(org)))
      return reply(res, 400, { message: 'Invalid organization ID.' });
    return reply(res, 200, await this.models.list(org, true));
  };

  changeModel = async (req: Request, res: Response) =>
    reply(res, 200, await this.models.change(req.body, currentUser(req).id));

  dashboard = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.admin.dashboard());

  organizations = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<PaginationQueryDto>(req);
    return reply(
      res,
      200,
      await this.admin.organizations({
        ...q,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        status: typeof req.query.status === 'string' ? req.query.status : undefined,
      }),
    );
  };

  organization = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.organization(pathParam(req, 'id')));

  updateOrganizationStatus = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { status?: 'ACTIVE' | 'SUSPENDED' | 'BLOCKED'; reason?: string };
    return reply(res, 200, await this.admin.updateOrganizationStatus(pathParam(req, 'id'), body.status ?? 'SUSPENDED', body.reason));
  };

  addOrganizationCredits = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { credits?: number; amount?: number; reason?: string };
    const amount = Number(body.credits ?? body.amount ?? 0);
    return reply(res, 200, await this.admin.addCredits(pathParam(req, 'id'), amount, body.reason ?? 'Super Admin adjustment', currentUser(req).id));
  };

  changeOrganizationPlan = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { planKey?: string; billingCycle?: 'MONTHLY' | 'YEARLY' };
    return reply(
      res,
      200,
      await this.admin.changeOrganizationPlan(pathParam(req, 'id'), body.planKey ?? 'free', body.billingCycle ?? 'MONTHLY', currentUser(req).id),
    );
  };

  users = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<PaginationQueryDto>(req);
    return reply(
      res,
      200,
      await this.admin.users({
        ...q,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
      }),
    );
  };

  updateUserStatus = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { status?: 'ACTIVE' | 'SUSPENDED' };
    return reply(res, 200, await this.admin.updateUserStatus(pathParam(req, 'id'), body.status ?? 'SUSPENDED', currentUser(req).id));
  };

  subscriptions = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.subscriptions(validatedQuery<PaginationQueryDto>(req)));

  plans = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.admin.plans());

  deletePlan = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.deletePlan(pathParam(req, 'id'), currentUser(req).id));

  payments = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.payments(validatedQuery<PaginationQueryDto>(req)));

  createPlan = async (req: Request, res: Response): Promise<void> =>
    reply(res, 201, await this.admin.createPlan(req.body, currentUser(req).id));

  updatePlan = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.updatePlan(pathParam(req, 'id'), (req.body ?? {}) as Record<string, unknown>, currentUser(req).id));

  credits = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.creditsOverview(validatedQuery<PaginationQueryDto>(req)));

  addCredits = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { organizationId: string; amount: number; reason?: string };
    return reply(res, 200, await this.admin.addCredits(body.organizationId, Number(body.amount), body.reason ?? 'Super Admin adjustment', currentUser(req).id));
  };

  analytics = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.admin.analytics());

  features = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.admin.features());

  updateFeature = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.admin.updateFeature(pathParam(req, 'key'), req.body, currentUser(req).id));

  auditLogs = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.platform.auditLogs(validatedQuery<PaginationQueryDto>(req) as never));

  settings = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.settings());

  updateSettings = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { settings?: Record<string, unknown> };
    return reply(res, 200, await this.platform.updateSettings(body.settings ?? {}, currentUser(req).id));
  };
}
