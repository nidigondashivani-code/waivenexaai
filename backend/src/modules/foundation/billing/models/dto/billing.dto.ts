import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsUUID, IsOptional, IsString, Length, Matches, Max, MaxLength, Min, ValidateIf } from 'class-validator';
import { NormalizeEmail, Trim } from '#common/controllers/http/transforms.js';
import { PaginationQueryDto } from '#common/controllers/http/pagination.js';
import { IsCountryCode } from '#common/services/locale/locale.validators.js';
import { BILLING_CURRENCIES, PLAN_IDS } from '../constants/plans.js';

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value));
const nullable = () => ValidateIf((_o, v) => v !== null && v !== undefined);

export class ChangePlanDto {
  @ApiProperty({ enum: PLAN_IDS })
  @IsIn(PLAN_IDS)
  planId!: (typeof PLAN_IDS)[number];

  @ApiProperty({ enum: ['MONTHLY', 'YEARLY'] })
  @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle!: 'MONTHLY' | 'YEARLY';

  @ApiPropertyOptional({ example: 'LAUNCH20' })
  @IsOptional() @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'couponCode must be 3–40 letters, digits, - or _' })
  couponCode?: string;
}

export class PreviewPlanQueryDto {
  @ApiProperty({ enum: PLAN_IDS })
  @IsIn(PLAN_IDS)
  planId!: (typeof PLAN_IDS)[number];

  @ApiProperty({ enum: ['MONTHLY', 'YEARLY'] })
  @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle!: 'MONTHLY' | 'YEARLY';

  @ApiPropertyOptional()
  @IsOptional() @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'couponCode must be 3–40 letters, digits, - or _' })
  couponCode?: string;
}

export class CouponCodeDto {
  @ApiProperty({ example: 'LAUNCH20' })
  @upper() @IsString() @Matches(/^[A-Z0-9_-]{3,40}$/, { message: 'code must be 3–40 letters, digits, - or _' })
  code!: string;

  @ApiPropertyOptional({ enum: PLAN_IDS, description: 'Plan to check the coupon against (defaults to the current plan)' })
  @IsOptional() @IsIn(PLAN_IDS)
  planId?: (typeof PLAN_IDS)[number];

  @ApiPropertyOptional({ enum: ['MONTHLY', 'YEARLY'] })
  @IsOptional() @IsIn(['MONTHLY', 'YEARLY'])
  billingCycle?: 'MONTHLY' | 'YEARLY';
}

export class UpdateBillingAccountDto {
  @ApiPropertyOptional({ nullable: true, example: 'billing@acme.com' })
  @nullable() @NormalizeEmail() @IsEmail() @MaxLength(254)
  billingEmail?: string | null;

  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(200) companyName?: string | null;
  @ApiPropertyOptional({ nullable: true, example: '29ABCDE1234F1Z5' })
  @nullable() @Trim() @IsString() @MaxLength(50) @Matches(/^[A-Za-z0-9 .\-/]+$/, { message: 'taxId may contain letters, digits, spaces, . - /' })
  taxId?: string | null;
  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(200) addressLine1?: string | null;
  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(200) addressLine2?: string | null;
  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(100) city?: string | null;
  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(100) region?: string | null;
  @ApiPropertyOptional({ nullable: true }) @nullable() @Trim() @IsString() @MaxLength(20) postalCode?: string | null;
  @ApiPropertyOptional({ nullable: true, example: 'IN' }) @nullable() @upper() @IsCountryCode() country?: string | null;

  @ApiPropertyOptional({ enum: BILLING_CURRENCIES, description: 'Currency of future invoices' })
  @IsOptional() @upper() @IsIn(BILLING_CURRENCIES)
  currency?: (typeof BILLING_CURRENCIES)[number];
}

export const PAYMENT_METHOD_TYPES = ['card', 'upi', 'bank_account'] as const;

export class CreatePaymentMethodDto {
  @ApiProperty({ enum: PAYMENT_METHOD_TYPES })
  @IsIn(PAYMENT_METHOD_TYPES)
  type!: (typeof PAYMENT_METHOD_TYPES)[number];

  @ApiProperty({ description: 'Token from the gateway\'s client SDK (pm_…, token_…) or the manual reference. Never a card number.' })
  @Trim() @IsString() @Length(3, 255) @Matches(/^[A-Za-z0-9_\-.:@]+$/, { message: 'providerRef must be a gateway token' })
  providerRef!: string;

  @ApiPropertyOptional({ example: 'visa' }) @IsOptional() @Trim() @IsString() @MaxLength(40) brand?: string;
  @ApiPropertyOptional({ example: '4242' }) @IsOptional() @Matches(/^\d{4}$/, { message: 'last4 must be 4 digits' }) last4?: string;
  @ApiPropertyOptional({ minimum: 1, maximum: 12 }) @IsOptional() @IsInt() @Min(1) @Max(12) expMonth?: number;
  @ApiPropertyOptional({ minimum: 2000, maximum: 2100 }) @IsOptional() @IsInt() @Min(2000) @Max(2100) expYear?: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120) holderName?: string;

  @ApiPropertyOptional({ description: 'Make this the default method' })
  @IsOptional() @IsBoolean()
  makeDefault?: boolean;
}

export class ListInvoicesQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'] })
  @IsOptional() @IsIn(['DRAFT', 'OPEN', 'PAID', 'VOID', 'UNCOLLECTIBLE'])
  status?: 'DRAFT' | 'OPEN' | 'PAID' | 'VOID' | 'UNCOLLECTIBLE';
}

export class InvoiceDownloadQueryDto {
  @ApiPropertyOptional({ enum: ['html', 'csv'], default: 'html' })
  @IsOptional() @IsIn(['html', 'csv'])
  format?: 'html' | 'csv';
}

export class RecordPaymentDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Payment method used (defaults to the default method)' })
  @IsOptional() @IsUUID()
  paymentMethodId?: string;

  @ApiPropertyOptional({ example: 'NEFT UTR 1234567890', description: 'Bank / transfer reference' })
  @IsOptional() @Trim() @IsString() @MaxLength(120)
  reference?: string;
}

export class ConfirmCheckoutDto {
  @ApiProperty({ description: 'Gateway checkout id from the return URL (Stripe session_id / Razorpay razorpay_payment_link_id)' })
  @IsString() @Matches(/^[A-Za-z0-9_]{6,255}$/, { message: 'sessionId must be a gateway checkout id' })
  sessionId!: string;
}
