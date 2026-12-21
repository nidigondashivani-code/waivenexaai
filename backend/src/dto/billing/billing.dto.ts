import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsUUID, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { NormalizeEmail, Trim } from '#app/validators/common/transforms.js';
import { PaginationQueryDto } from '#app/dto/common/pagination.js';
import { IsCountryCode } from '#app/validators/common/locale.validators.js';
import { BILLING_CURRENCIES, PLAN_KEY_PATTERN } from '#app/constants/billing/plans.js';

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const nullable = () => ValidateIf((_o, v) => v !== null && v !== undefined);

export class ChangePlanDto {
  @IsString() @Matches(PLAN_KEY_PATTERN, { message: "must be a plan key" })
  planId!: string;

  @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle!: 'MONTHLY' | 'YEARLY';

  @IsOptional() @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'couponCode must be 3–40 letters, digits, - or _' })
  couponCode?: string;
}

export class PreviewPlanQueryDto {
  @IsString() @Matches(PLAN_KEY_PATTERN, { message: "must be a plan key" })
  planId!: string;

  @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle!: 'MONTHLY' | 'YEARLY';

  @IsOptional() @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'couponCode must be 3–40 letters, digits, - or _' })
  couponCode?: string;
}

export class CouponCodeDto {
  @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'code must be 3–40 letters, digits, - or _' })
  code!: string;

  @IsOptional() @IsString() @Matches(PLAN_KEY_PATTERN, { message: "must be a plan key" })
  planId?: string;

  @IsOptional() @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle?: 'MONTHLY' | 'YEARLY';
}

export class UpdateBillingAccountDto {
  @nullable() @NormalizeEmail() @IsEmail() @MaxLength(254)
  billingEmail?: string | null;

  @nullable() @Trim() @IsString() @MaxLength(200) companyName?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(50) @Matches(/^[A-Za-z0-9 .\-/]+$/, { message: 'taxId may contain letters, digits, spaces, . - /' })
  taxId?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(200) addressLine1?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(200) addressLine2?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(100) city?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(100) region?: string | null;
  @nullable() @Trim() @IsString() @MaxLength(20) postalCode?: string | null;
  @nullable() @upper() @IsCountryCode() country?: string | null;

  @IsOptional() @upper() @IsIn(BILLING_CURRENCIES)
  currency?: (typeof BILLING_CURRENCIES)[number];
}

export const PAYMENT_METHOD_TYPES = ['card', 'upi', 'bank_account'] as const;

export class CreatePaymentMethodDto {
  @IsIn(PAYMENT_METHOD_TYPES)
  type!: (typeof PAYMENT_METHOD_TYPES)[number];

  @Trim() @IsString() @Length(3, 255) @Matches(/^[A-Za-z0-9_\-.:@]+$/, { message: 'providerRef must be a gateway token' })
  providerRef!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(40) brand?: string;
  @IsOptional() @Matches(/^\d{4}$/, { message: 'last4 must be 4 digits' }) last4?: string;
  @IsOptional() @IsInt() @Min(1) @Max(12) expMonth?: number;
  @IsOptional() @IsInt() @Min(2000) @Max(2100) expYear?: number;
  @IsOptional() @Trim() @IsString() @MaxLength(120) holderName?: string;

  @IsOptional() @IsBoolean()
  makeDefault?: boolean;
}

export class ListInvoicesQueryDto extends PaginationQueryDto {
  @IsOptional() @IsIn(['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'])
  status?: 'DRAFT' | 'OPEN' | 'PAID' | 'VOID' | 'UNCOLLECTIBLE';
}

export class InvoiceDownloadQueryDto {
  @IsOptional() @IsIn(['html', 'csv'])
  format?: 'html' | 'csv';
}

export class RecordPaymentDto {
  @IsOptional() @IsUUID()
  paymentMethodId?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(120)
  reference?: string;
}

/** POST /subscription/create and /subscription/upgrade */
export class CreateSubscriptionDto {
  @IsString() @Matches(PLAN_KEY_PATTERN, { message: 'planKey must be a plan key' })
  planKey!: string;

  @IsOptional() @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle?: 'MONTHLY' | 'YEARLY';
}

/** What Razorpay Checkout hands the browser after a successful payment. */
export class VerifySubscriptionDto {
  @IsString() @Matches(/^pay_[A-Za-z0-9]{6,40}$/, { message: 'razorpay_payment_id is not a Razorpay payment id' })
  razorpay_payment_id!: string;

  @IsString() @Matches(/^sub_[A-Za-z0-9]{6,40}$/, { message: 'razorpay_subscription_id is not a Razorpay subscription id' })
  razorpay_subscription_id!: string;

  @IsString() @Matches(/^[a-f0-9]{64}$/, { message: 'razorpay_signature is not a signature' })
  razorpay_signature!: string;
}

export class ConfirmCheckoutDto {
  @IsString() @Matches(/^[A-Za-z0-9_]{6,255}$/, { message: 'sessionId must be a gateway checkout id' })
  sessionId!: string;
}

/** POST /subscription/create-checkout (Stripe Subscription Checkout) */
export class CreateStripeCheckoutDto {
  @IsString() @Length(2, 100)
  planId!: string;

  @IsOptional() @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle?: 'MONTHLY' | 'YEARLY';
}
