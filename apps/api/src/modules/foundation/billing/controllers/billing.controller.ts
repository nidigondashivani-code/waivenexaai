import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Post, Put, Query, Req, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProduces, ApiResponse, ApiSecurity, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { Permissions } from '#common/controllers/decorators/permissions.decorator.js';
import type { AuthUser } from '#common/controllers/decorators/current-user.decorator.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { ErrorResponseDto } from '#modules/auth/models/dto/auth-responses.dto.js';
import { OrgId, UuidParam } from '#shared/controllers/decorators/org-param.js';
import { BillingProviderFactory } from '../services/providers/billing-providers.js';
import { BillingService } from '../services/billing.service.js';
import { InvoicesService } from '../services/invoices.service.js';
import { PaymentMethodsService } from '../services/payment-methods.service.js';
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
} from '../models/dto/billing.dto.js';

@ApiTags('billing')
@ApiBearerAuth()
@ApiSecurity('api-key')
@ApiResponse({ status: 403, type: ErrorResponseDto, description: 'NOT_A_MEMBER / INSUFFICIENT_PERMISSIONS' })
@Controller('organizations/:organizationId/billing')
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly invoices: InvoicesService,
    private readonly methods: PaymentMethodsService,
    private readonly providers: BillingProviderFactory,
  ) {}

  @Get()
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Current subscription, billing provider and currency' })
  overview(@OrgId() organizationId: string) {
    return this.billing.overview(organizationId);
  }

  @Get('plans')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Plan catalog with prices in the organization\'s billing currency' })
  plans(@OrgId() organizationId: string) {
    return this.billing.plans(organizationId);
  }

  @Get('plans/preview')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Price, proration credit, coupon discount and blockers for a plan change' })
  preview(@OrgId() organizationId: string, @Query() q: PreviewPlanQueryDto) {
    return this.billing.previewChange(organizationId, q.planId, q.billingCycle, q.couponCode);
  }

  @Post('subscription/change')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Upgrade / downgrade / switch cycle. Manual billing applies now and invoices; gateways return a checkout URL.' })
  @ApiResponse({ status: 409, type: ErrorResponseDto, description: 'PLAN_UNCHANGED / SEAT_LIMIT_EXCEEDED / STORAGE_LIMIT_EXCEEDED' })
  @ApiResponse({ status: 503, type: ErrorResponseDto, description: 'BILLING_PROVIDER_NOT_CONFIGURED' })
  change(@OrgId() organizationId: string, @Req() req: Request, @Body() dto: ChangePlanDto) {
    return this.billing.changePlan(organizationId, dto, (req.user as AuthUser | undefined)?.email ?? null);
  }

  @Post('checkout/confirm')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'After a hosted checkout: verify the payment with the gateway and apply the plan change (idempotent)' })
  confirmCheckout(@OrgId() organizationId: string, @Body() dto: ConfirmCheckoutDto) {
    return this.billing.confirmCheckout(organizationId, dto.sessionId);
  }

  @Post('subscription/cancel')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Cancel at the end of the current period (falls back to Free)' })
  cancel(@OrgId() organizationId: string) {
    return this.billing.cancel(organizationId);
  }

  @Post('subscription/resume')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Undo a scheduled cancellation' })
  resume(@OrgId() organizationId: string) {
    return this.billing.resume(organizationId);
  }

  @Get('usage')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'This month\'s usage against plan limits (seats, storage, AI credits, voice, WhatsApp, API calls)' })
  usage(@OrgId() organizationId: string) {
    return this.billing.usageSummary(organizationId);
  }

  @Get('account')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Billing contact, address, tax id and currency' })
  account(@OrgId() organizationId: string) {
    return this.billing.account(organizationId);
  }

  @Put('account')
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Update billing details' })
  updateAccount(@OrgId() organizationId: string, @Body() dto: UpdateBillingAccountDto) {
    return this.billing.updateAccount(organizationId, dto);
  }

  @Get('invoices')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Invoices (filter by status, search by number)' })
  listInvoices(@OrgId() organizationId: string, @Query() q: ListInvoicesQueryDto) {
    return this.invoices.list(organizationId, q);
  }

  @Get('invoices/:invoiceId')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Invoice with line items and payments' })
  getInvoice(@OrgId() organizationId: string, @UuidParam('invoiceId') id: string) {
    return this.invoices.get(organizationId, id);
  }

  @Get('invoices/:invoiceId/download')
  @Permissions('billing:read')
  @ApiProduces('text/html', 'text/csv')
  @ApiOperation({ summary: 'Download the invoice / receipt as HTML (printable) or CSV' })
  async download(@OrgId() organizationId: string, @UuidParam('invoiceId') id: string, @Query() q: InvoiceDownloadQueryDto, @Res() res: Response) {
    const file = await this.invoices.render(organizationId, id, q.format ?? 'html');
    res.setHeader('Content-Type', file.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${file.filename.replace(/[^\w.-]/g, '_')}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.body);
  }

  @Post('invoices/:invoiceId/pay')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Record an offline payment (bank transfer, PO) for an open invoice. Manual billing only.' })
  pay(@OrgId() organizationId: string, @UuidParam('invoiceId') id: string, @Body() dto: RecordPaymentDto) {
    return this.invoices.recordPayment(organizationId, id, dto, this.providers.get().name);
  }

  @Get('payments')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Payment history' })
  payments(@OrgId() organizationId: string, @Query() q: PaginationQueryDto) {
    return this.invoices.payments(organizationId, q);
  }

  @Get('payment-methods')
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Saved payment methods (display details only)' })
  listMethods(@OrgId() organizationId: string) {
    return this.methods.list(organizationId);
  }

  @Post('payment-methods')
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Save a tokenised payment method (gateway token + brand / last 4 / expiry; never a card number)' })
  addMethod(@OrgId() organizationId: string, @Body() dto: CreatePaymentMethodDto) {
    return this.methods.create(organizationId, this.providers.get().name, dto);
  }

  @Post('payment-methods/:methodId/default')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Make a payment method the default' })
  setDefault(@OrgId() organizationId: string, @UuidParam('methodId') id: string) {
    return this.methods.setDefault(organizationId, id);
  }

  @Delete('payment-methods/:methodId')
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Remove a payment method' })
  removeMethod(@OrgId() organizationId: string, @UuidParam('methodId') id: string) {
    return this.methods.remove(organizationId, id);
  }

  @Post('coupons/validate')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:read')
  @ApiOperation({ summary: 'Check a coupon against a plan and show the discount' })
  @ApiResponse({ status: 400, type: ErrorResponseDto, description: 'COUPON_EXPIRED / COUPON_EXHAUSTED / COUPON_NOT_APPLICABLE …' })
  validateCoupon(@OrgId() organizationId: string, @Body() dto: CouponCodeDto) {
    return this.billing.validateCoupon(organizationId, dto.code, dto.planId, dto.billingCycle);
  }

  @Post('coupons/apply')
  @HttpCode(HttpStatus.OK)
  @Permissions('billing:manage')
  @ApiOperation({ summary: 'Apply a coupon to future renewals of the current plan' })
  applyCoupon(@OrgId() organizationId: string, @Body() dto: CouponCodeDto) {
    return this.billing.applyCoupon(organizationId, dto.code);
  }
}
