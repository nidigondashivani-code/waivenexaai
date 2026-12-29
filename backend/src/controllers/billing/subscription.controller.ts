import type { Request, Response } from 'express';
import { currentUser, pathParam, validatedBody, validatedQuery } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { PaginationQueryDto } from '#app/dto/common/pagination.js';
import type { ConfirmCheckoutDto, CreateStripeCheckoutDto, CreateSubscriptionDto, VerifySubscriptionDto } from '#app/dto/billing/billing.dto.js';
import type { StripeSubscriptionService } from '#app/services/billing/stripe-subscription.service.js';
import type { SubscriptionService } from '#app/services/billing/subscription.service.js';

function resolveOrgId(req: Request): string {
  return req.params.organizationId ? pathParam(req, 'organizationId') : req.membership!.organizationId;
}

export class SubscriptionController {
  constructor(
    private readonly subscriptions: SubscriptionService,
    private readonly stripeSubscriptions?: StripeSubscriptionService,
  ) {}

  /** Public plan catalog (database-driven, no authentication required). */
  plans = async (_req: Request, res: Response): Promise<void> => reply(res, 200, await this.subscriptions.plans());

  /** Current organization subscription, credit wallet summary, and gateway configuration. */
  current = async (req: Request, res: Response): Promise<void> => {
    const organizationId = resolveOrgId(req);
    await this.stripeSubscriptions?.reconcilePendingCheckouts(organizationId).catch(() => undefined);
    return reply(res, 200, await this.subscriptions.current(organizationId));
  };

  /** Start a subscription (free trial activates immediately; paid plans return Razorpay checkout). */
  create = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<CreateSubscriptionDto>(req);
    const user = currentUser(req);
    return reply(
      res,
      200,
      await this.subscriptions.create(resolveOrgId(req), { userId: user.id, email: user.email ?? null, name: null }, dto),
    );
  };

  /** Upgrade to a new plan. */
  upgrade = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<CreateSubscriptionDto>(req);
    const user = currentUser(req);
    return reply(
      res,
      200,
      await this.subscriptions.upgrade(resolveOrgId(req), { userId: user.id, email: user.email ?? null, name: null }, dto),
    );
  };

  /** Verify Razorpay Checkout signature and activate the subscription. */
  verify = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<VerifySubscriptionDto>(req);
    return reply(res, 200, await this.subscriptions.verify(resolveOrgId(req), dto));
  };

  /** Cancel auto-renewal at the end of the current billing period. */
  cancel = async (req: Request, res: Response): Promise<void> =>
    reply(res, 200, await this.subscriptions.cancel(resolveOrgId(req)));

  /** Gateway payment transaction history for the organization. */
  payments = async (req: Request, res: Response): Promise<void> => {
    const q = validatedQuery<PaginationQueryDto>(req);
    return reply(res, 200, await this.subscriptions.payments(resolveOrgId(req), q));
  };

  /** Razorpay webhook endpoint (verified via X-Razorpay-Signature against rawBody). */
  webhook = async (req: Request, res: Response): Promise<void> => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = req.header('x-razorpay-signature');
    const eventId = req.header('x-razorpay-event-id');
    return reply(res, 200, await this.subscriptions.handleWebhook(rawBody, signature, eventId));
  };

  /** Create a Stripe Subscription Checkout Session (`mode: "subscription"`). */
  createCheckout = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<CreateStripeCheckoutDto>(req);
    const user = currentUser(req);
    return reply(
      res,
      200,
      await this.stripeSubscriptions!.createCheckout(resolveOrgId(req), { userId: user.id, email: user.email ?? null, name: null }, dto),
    );
  };

  /** Confirm a completed Stripe Checkout Session on return to `/subscription/success`. */
  confirmStripeCheckout = async (req: Request, res: Response): Promise<void> => {
    const dto = validatedBody<ConfirmCheckoutDto>(req);
    return reply(res, 200, await this.stripeSubscriptions!.confirmCheckout(resolveOrgId(req), dto.sessionId));
  };

  /** Stripe webhook endpoint (verified via Stripe-Signature against rawBody). */
  stripeWebhook = async (req: Request, res: Response): Promise<void> => {
    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
    const signature = req.header('stripe-signature');
    return reply(res, 200, await this.stripeSubscriptions!.handleWebhook(rawBody, signature));
  };
}
