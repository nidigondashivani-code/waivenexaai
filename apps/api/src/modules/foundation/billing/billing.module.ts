import { Module } from '@nestjs/common';
import { BillingController } from './controllers/billing.controller.js';
import { BillingProviderFactory } from './services/providers/billing-providers.js';
import { BillingRepository } from './models/repositories/billing.repository.js';
import { BillingService } from './services/billing.service.js';
import { CouponsRepository } from './models/repositories/coupons.repository.js';
import { InvoicesRepository } from './models/repositories/invoices.repository.js';
import { PaymentMethodsRepository } from './models/repositories/payment-methods.repository.js';
import { CouponsService } from './services/coupons.service.js';
import { InvoicesService } from './services/invoices.service.js';
import { PaymentMethodsService } from './services/payment-methods.service.js';

/**
 * Foundation › Billing: plans (code catalog in plans.ts), subscription lifecycle with proration,
 * invoices and receipts, payments, tokenised payment methods, coupons, and usage vs. plan limits.
 * UsageService (metering) is provided by the Foundation core so every module can report usage.
 */
@Module({
  controllers: [BillingController],
  providers: [
    BillingService,
    InvoicesService,
    PaymentMethodsService,
    CouponsService,
    BillingProviderFactory,
    BillingRepository,
    InvoicesRepository,
    PaymentMethodsRepository,
    CouponsRepository,
  ],
  exports: [BillingService],
})
export class BillingModule {}
