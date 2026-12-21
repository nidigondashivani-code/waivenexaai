import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { CreditService } from '#app/services/billing/credit.service.js';
import type { CreditUsageQueryDto, ListCreditTransactionsQueryDto, MyCreditUsageQueryDto } from '#app/dto/credits/credits.dto.js';

const filterOf = (q: ListCreditTransactionsQueryDto) => ({
  feature: q.feature,
  kind: q.kind,
  userId: q.userId,
  from: q.from ? new Date(q.from) : undefined,
  to: q.to ? new Date(q.to) : undefined,
});

const resolveOrgId = (req: Request): string => (req.params.organizationId ? pathParam(req, 'organizationId') : req.membership!.organizationId);

export class CreditsController {
  constructor(private readonly credits: CreditService) {}

  /** The organization's wallet: allocated, purchased, used, remaining and expired credits */
  wallet = async (req: Request, res: Response): Promise<void> => reply(res, 200, await this.credits.wallet(resolveOrgId(req)));

  /** Every credit transaction of the organization (filter by feature, kind, user and dates) */
  transactions = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<ListCreditTransactionsQueryDto>(req);
    return reply(res, 200, await this.credits.transactions(resolveOrgId(req), filterOf(q), q));
  };

  /** Credits used per day, week or month, split by feature */
  usage = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<CreditUsageQueryDto>(req);
    return reply(res, 200, await this.credits.usageReport(resolveOrgId(req), q.range, q.userId));
  };

  /** The caller's own credit usage */
  myUsage = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<MyCreditUsageQueryDto>(req);
    return reply(res, 200, await this.credits.usageReport(resolveOrgId(req), q.range, currentUser(req).id));
  };

  /** The caller's own credit transactions */
  myTransactions = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<ListCreditTransactionsQueryDto>(req);
    return reply(res, 200, await this.credits.transactions(resolveOrgId(req), { ...filterOf(q), userId: currentUser(req).id }, q));
  };

  /** Subscription plans with their monthly credits and limits */
  plans = async (_req: Request, res: Response): Promise<void> => reply(res, 200, { plans: (await this.credits.plans()).filter((p) => p.active) });

  /** Deduct credits for an operation (e.g. 15 credits per voice call minute). */
  deduct = async (req: Request, res: Response): Promise<void> => {
    const body = (req.body ?? {}) as { organizationId?: string; credits?: number; feature?: string; referenceId?: string; description?: string };
    const orgId = body.organizationId ?? resolveOrgId(req);
    return reply(
      res,
      200,
      await this.credits.deduct({
        organizationId: orgId,
        userId: currentUser(req).id,
        credits: Number(body.credits ?? 15),
        feature: body.feature ?? 'voice_call',
        referenceId: body.referenceId,
        description: body.description,
      }),
    );
  };
}
