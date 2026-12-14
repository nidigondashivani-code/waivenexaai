import { Module } from '@nestjs/common';
import { BillingController } from './billing.controller.js';
import { BillingProviderFactory } from './billing-providers.js';
import { BillingService } from './billing.service.js';
import { CouponsService } from './coupons.service.js';
import { InvoicesService } from './invoices.service.js';
import { PaymentMethodsService } from './payment-methods.service.js';

/**
 * Foundation › Billing: plans (code catalog in plans.ts), subscription lifecycle with proration,
 * invoices and receipts, payments, tokenised payment methods, coupons, and usage vs. plan limits.
 * UsageService (metering) is provided by the Foundation core so every module can report usage.
 */
@Module({
  controllers: [BillingController],
  providers: [BillingService, InvoicesService, PaymentMethodsService, CouponsService, BillingProviderFactory],
  exports: [BillingService],
})
export class BillingModule {}
