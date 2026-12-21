import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { PlatformService } from '#app/services/platform/platform.service.js';
import type {
  GrantCreditsDto, ListPlatformOrganizationsQueryDto, PlatformAuditQueryDto, SuspendOrganizationDto, UpdatePlanDto, UpdatePlatformSettingsDto,
} from '#app/dto/platform/platform.dto.js';

const org = (req: Request) => pathParam(req, 'organizationId');

export class PlatformController {
  constructor(private readonly platform: PlatformService) {}

  /** Platform dashboard: organizations, users, subscriptions and AI usage across the platform */
  overview = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.overview());

  /** Every organization (search, filter by status and plan) */
  organizations = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.organizations(validatedQuery<ListPlatformOrganizationsQueryDto>(req)));

  /** One organization with its owners, people, plan and credits */
  organization = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.organization(org(req)));

  /** Suspend an organization: its members can no longer use it */
  suspend = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.suspend(org(req), validatedBody<SuspendOrganizationDto>(req).reason));

  /** Reactivate a suspended organization */
  reactivate = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.reactivate(org(req)));

  /** Give an organization extra credits */
  grantCredits = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.platform.grantCredits(org(req), validatedBody<GrantCreditsDto>(req), currentUser(req).id));

  /** Subscription plans, including inactive ones */
  plans = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.plans());

  /** Change a plan's credits, limits, features or availability */
  updatePlan = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.updatePlan(pathParam(req, 'planKey'), validatedBody<UpdatePlanDto>(req)));

  /** Audit logs of every organization */
  auditLogs = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.auditLogs(validatedQuery<PlatformAuditQueryDto>(req)));

  /** Platform settings */
  settings = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.platform.settings());

  /** Change platform settings */
  updateSettings = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.platform.updateSettings(validatedBody<UpdatePlatformSettingsDto>(req).settings, currentUser(req).id));
}
