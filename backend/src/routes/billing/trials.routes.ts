import { pricingSchema } from '#app/services/billing/display-pricing.js';
import { Router, type RequestHandler } from 'express';
import type { Container } from '#app/container/index.js';
import type { RouteGuards } from '#app/middleware/index.js';
import { currentUser } from '#app/helpers/request.js';
import { BadRequestException, ForbiddenException, ConflictException } from '#app/utils/http-exceptions.js';
import { getPlan } from '#app/constants/billing/plans.js';
import { addMonths } from '#app/services/billing/billing.service.js';
import { effectiveStatus } from '#app/services/billing/subscription-guard.js';

function integer(value: unknown, min: number, max: number) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) throw new BadRequestException('Invalid trial setting');
  return value;
}
function plan(value: unknown) {
  const result = typeof value === 'string' && getPlan(value);
  if (!result || result.id === 'free') throw new BadRequestException('Choose a paid plan');
  return result;
}

export function trialRoutes({ prisma: db, services: s }: Container, guards: RouteGuards) {
  const router = Router({ mergeParams: true });
  router.use(guards.rateLimit('trial.status'), guards.authenticate);
  router.get('/', async (req, res) => {
    const member = await s.membershipResolver.resolve(req);
    const admin = member.principal === 'user' && await s.subscriptionGuard.superAdmin(member.userId);
    const sub = await db.subscription.findUnique({ where: { organizationId: member.organizationId } });
    res.set('Cache-Control', 'no-store').json({
      admin, serverTime: Date.now(),
      subscription: sub?.trialUsed ? {
        status: effectiveStatus(sub), start: sub.trialStartedAt, end: sub.trialEndsAt,
        calls: sub.trialCalls, agents: sub.trialAgents,
        used: sub.trialUsage, limit: sub.trialLimit, requestedPlan: sub.requestedPlan,
      } : null,
    });
  });
  router.post('/request', guards.requireRoles('ADMIN'), guards.requirePermissions('billing:manage'), async (req, res) => {
    const organizationId = req.membership!.organizationId;
    const requestedPlan = plan(req.body?.plan).id;
    const sub = await db.subscription.findUnique({ where: { organizationId } });
    if (!sub?.trialUsed || effectiveStatus(sub) === 'ACTIVE') throw new ConflictException('No upgrade required');
    if (sub.requestedPlan !== requestedPlan) {
      const updated = await db.subscription.update({ where: { id: sub.id, updatedAt: sub.updatedAt }, data: { requestedPlan } });
      await s.auditService.updated('trials', 'subscription', sub, updated, organizationId);
    }
    res.json({ requestedPlan });
  });
  return router;
}

export function adminTrialRoutes({ prisma: db, services: s }: Container, guards: RouteGuards) {
  const router = Router();
  const admin: RequestHandler = async (req, _res, next) => {
    if (req.apiKey || !await s.subscriptionGuard.superAdmin(currentUser(req).id)) throw new ForbiddenException('Platform administrator required');
    next();
  };
  router.use(guards.rateLimit('trial.admin'), guards.authenticate, admin);
  router.get('/', async (req, res) => {
    const skip = integer(Number(req.query.offset ?? 0), 0, 10000000);
    const [rows, policy] = await Promise.all([
      db.subscription.findMany({ where: { trialUsed: true }, include: { organization: { select: { name: true } } },
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], skip, take: 51 }),
      db.trialPolicy.findUniqueOrThrow({ where: { id: 1 } }),
    ]);
    res.set('Cache-Control', 'no-store').json({ policy, more: rows.length > 50, rows: rows.slice(0, 50).map(sub => ({
      id: sub.id, name: sub.organization.name, status: effectiveStatus(sub), end: sub.trialEndsAt,
      used: sub.trialUsage, limit: sub.trialLimit, converted: !!sub.activatedAt, requestedPlan: sub.requestedPlan,
    })) });
  });
  router.get('/logs', async (req, res) => {
    const skip = integer(Number(req.query.offset ?? 0), 0, 10000000);
    res.json(await db.auditLog.findMany({ where: { module: 'trials' }, orderBy: { createdAt: 'desc' }, take: 50, skip,
      select: { createdAt: true, organizationId: true, actorUserId: true, entityType: true, newValue: true, action: true } }));
  });
  router.post('/pricing', async (req,res) => {
    const parsed = pricingSchema.safeParse(req.body);
    if (!parsed.success) throw new BadRequestException('Invalid regional prices or currency settings');
    const {version,...settings} = parsed.data;
    await db.$transaction(async tx => {
      const old = await tx.displayPricing.findUniqueOrThrow({where:{id:1}});
      const result = await tx.displayPricing.updateMany({where:{id:1,version},data:{settings,version:{increment:1}}});
      if (!result.count) throw new ConflictException('Refresh pricing settings before saving');
      await tx.auditLog.create({data:{actorUserId:currentUser(req).id,module:'billing',action:'UPDATE',
        entityType:'displayPricing',entityId:'1',oldValue:old.settings!,newValue:settings}});
    });
    res.json({version:version+1});
  });
  router.post('/policy', async (req, res) => {
    const data = { hours: integer(req.body?.hours, 1, 720), operations: integer(req.body?.operations, 0, 10000) };
    await db.$transaction(async tx => {
      await tx.trialPolicy.update({ where: { id: 1 }, data });
      await tx.auditLog.create({ data: { actorUserId: currentUser(req).id, module: 'trials', action: 'UPDATE',
        entityType: 'policy', entityId: '1', newValue: data } });
    });
    res.json(data);
  });
  router.post('/:id', async (req, res) => {
    const id = String(req.params.id);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) throw new BadRequestException('Invalid subscription');
    const result = await db.$transaction(async tx => {
      const sub = await tx.subscription.findUniqueOrThrow({ where: { id, trialUsed: true } });
      const now = new Date();
      const action = req.body?.action;
      const change = () => {
        switch (action) {
          case 'limit': return { trialLimit: integer(req.body.operations, 0, 10000) };
          case 'extend': {
            if (!['TRIAL_ACTIVE', 'TRIAL_EXPIRED'].includes(sub.status) || sub.activatedAt) throw new ConflictException('Not eligible for extension');
            const end = new Date(Math.max(Date.now(), sub.trialEndsAt!.getTime()) + integer(req.body.hours, 1, 720) * 3600000);
            return { status: 'TRIAL_ACTIVE' as const, trialEndsAt: end, currentPeriodEnd: end, trialNotices: ['started'] };
          }
          case 'suspend': return { status: 'SUSPENDED' as const };
          case 'activate': {
            const selected = plan(req.body.plan);
            if (effectiveStatus(sub) === 'ACTIVE' || req.body.confirmed !== true) throw new ConflictException('Confirm offline authorization first');
            return { status: 'ACTIVE' as const, activatedAt: now, planKey: selected.id, provider: 'manual',
              seats: selected.limits.seats ?? 1, requestedPlan: null, billingCycle: 'MONTHLY' as const,
              currentPeriodStart: now, currentPeriodEnd: addMonths(now, 1), cancelAtPeriodEnd: false,
              trialNotices: sub.trialNotices.filter(n => n !== 'paid') };
          }
          default: throw new BadRequestException('Invalid subscription action');
        }
      };
      const data = change();
      const updated = await tx.subscription.update({ where: { id, updatedAt: sub.updatedAt, status: sub.status }, data });
      await tx.auditLog.create({ data: { actorUserId: currentUser(req).id, organizationId: sub.organizationId,
        module: 'trials', action: 'UPDATE', entityType: 'subscription', entityId: id,
        oldValue: { status: sub.status, limit: sub.trialLimit, end: sub.trialEndsAt?.toISOString() ?? null },
        newValue: { action, status: updated.status, plan: updated.planKey, limit: updated.trialLimit, end: updated.trialEndsAt?.toISOString() ?? null } } });
      return { status: effectiveStatus(updated) };
    });
    res.json(result);
  });
  return router;
}
