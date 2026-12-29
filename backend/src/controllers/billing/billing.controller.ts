import type { AuthUser } from '#app/types/auth-user.js';
import { pathParam, validatedQuery, validatedBody } from '#app/helpers/request.js';
import { reply } from '#app/helpers/reply.js';
import type { Request, Response } from 'express';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { BillingProviderFactory } from '#app/services/billing/providers/billing-providers.js';
import { BillingService } from '#app/services/billing/billing.service.js';
import { InvoicesService } from '#app/services/billing/invoices.service.js';
import { PaymentMethodsService } from '#app/services/billing/payment-methods.service.js';
import type { StripeSubscriptionService } from '#app/services/billing/stripe-subscription.service.js';
import {
  ChangePlanDto,
  ConfirmCheckoutDto,
  CouponCodeDto,
  CreatePaymentMethodDto,
  InvoiceDownloadQueryDto,
  ListInvoicesQueryDto,
  PreviewPlanQueryDto,
  RecordPaymentDto,
  UpdateBillingAccountDto,
} from '#app/dto/billing/billing.dto.js';

export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly invoices: InvoicesService,
    private readonly methods: PaymentMethodsService,
    private readonly providers: BillingProviderFactory,
    private readonly stripeSubscriptions?: StripeSubscriptionService,
  ) {}

  /** Current subscription, billing provider and currency */
  overview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    await this.stripeSubscriptions?.reconcilePendingCheckouts(organizationId).catch(() => undefined);
    return reply(res, 200, await this.billing.overview(organizationId));
  };

  /** Plan catalog with prices in the organization's billing currency */
  plans = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.billing.plans(organizationId));
  };

  /** Price, proration credit, coupon discount and blockers for a plan change */
  preview = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<PreviewPlanQueryDto>(req);
    return reply(res, 200, await this.billing.previewChange(organizationId, q.planId, q.billingCycle, q.couponCode));
  };

  /** Upgrade / downgrade / switch cycle. Manual billing applies now and invoices; gateways return a checkout URL. */
  change = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<ChangePlanDto>(req);
    return reply(res, 200, await this.billing.changePlan(organizationId, dto, (req.user as AuthUser | undefined)?.email ?? null));
  };

  /** After a hosted checkout: verify the payment with the gateway and apply the plan change (idempotent) */
  confirmCheckout = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<ConfirmCheckoutDto>(req);
    return reply(res, 200, await this.billing.confirmCheckout(organizationId, dto.sessionId));
  };

  /** Cancel at the end of the current period (falls back to Free) */
  cancel = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.billing.cancel(organizationId));
  };

  /** Undo a scheduled cancellation */
  resume = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.billing.resume(organizationId));
  };

  /** This month's usage against plan limits (seats, storage, AI credits, voice, WhatsApp, API calls) */
  usage = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.billing.usageSummary(organizationId));
  };

  /** Billing contact, address, tax id and currency */
  account = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.billing.account(organizationId));
  };

  /** Update billing details */
  updateAccount = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<UpdateBillingAccountDto>(req);
    return reply(res, 200, await this.billing.updateAccount(organizationId, dto));
  };

  /** Invoices (filter by status, search by number) */
  listInvoices = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<ListInvoicesQueryDto>(req);
    return reply(res, 200, await this.invoices.list(organizationId, q));
  };

  /** Invoice with line items and payments */
  getInvoice = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'invoiceId');
    return reply(res, 200, await this.invoices.get(organizationId, id));
  };

  /** Download the invoice / receipt as HTML (printable) or CSV */
  download = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'invoiceId');
    const q = validatedQuery<InvoiceDownloadQueryDto>(req);
    const file = await this.invoices.render(organizationId, id, q.format ?? 'html');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/[^\w.-]/g, '_')}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.body);
  };

  /** Record an offline payment (bank transfer, PO) for an open invoice. Manual billing only. */
  pay = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'invoiceId');
    const dto = validatedBody<RecordPaymentDto>(req);
    return reply(res, 200, await this.invoices.recordPayment(organizationId, id, dto, this.providers.get().name));
  };

  /** Payment history */
  payments = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const q = validatedQuery<PaginationQueryDto>(req);
    return reply(res, 200, await this.invoices.payments(organizationId, q));
  };

  /** Saved payment methods (display details only) */
  listMethods = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    return reply(res, 200, await this.methods.list(organizationId));
  };

  /** Save a tokenised payment method (gateway token + brand / last 4 / expiry; never a card number) */
  addMethod = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CreatePaymentMethodDto>(req);
    return reply(res, 201, await this.methods.create(organizationId, this.providers.get().name, dto));
  };

  /** Make a payment method the default */
  setDefault = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'methodId');
    return reply(res, 200, await this.methods.setDefault(organizationId, id));
  };

  /** Remove a payment method */
  removeMethod = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const id = pathParam(req, 'methodId');
    return reply(res, 200, await this.methods.remove(organizationId, id));
  };

  /** Check a coupon against a plan and show the discount */
  validateCoupon = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CouponCodeDto>(req);
    return reply(res, 200, await this.billing.validateCoupon(organizationId, dto.code, dto.planId, dto.billingCycle));
  };

  /** Apply a coupon to future renewals of the current plan */
  applyCoupon = async (req: Request, res: Response): Promise<void> => {
    const organizationId = pathParam(req, 'organizationId');
    const dto = validatedBody<CouponCodeDto>(req);
    return reply(res, 200, await this.billing.applyCoupon(organizationId, dto.code));
  };
}
