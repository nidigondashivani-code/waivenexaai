import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service.js';
import type { Coupon } from '../../generated/prisma/client.js';

export interface CouponView {
  code: string;
  description: string | null;
  percentOff: number | null;
  amountOff: number | null;
  currency: string | null;
  validUntil: Date | null;
  planIds: string[];
}

export const toCouponView = (c: Coupon): CouponView => ({
  code: c.code,
  description: c.description ?? null,
  percentOff: c.percentOff ?? null,
  amountOff: c.amountOff ?? null,
  currency: c.currency ?? null,
  validUntil: c.validUntil ?? null,
  planIds: c.planKeys,
});

/**
 * Platform-wide promotion codes (created by operations directly in the `coupons` table).
 * `check` validates without side effects; `redeem` counts a redemption atomically against the cap.
 */
@Injectable()
export class CouponsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Throws a 4xx with a specific code unless the coupon can be used for this plan and currency. */
  async check(code: string, planId: string, currency: string): Promise<Coupon> {
    const coupon = await this.prisma.coupon.findUnique({ where: { code: code.trim().toUpperCase() } });
    if (!coupon) throw new NotFoundException({ message: 'That coupon code does not exist', code: 'COUPON_NOT_FOUND' });
    if (!coupon.active) throw new BadRequestException({ message: 'This coupon is no longer active', code: 'COUPON_INACTIVE' });
    if (coupon.validUntil && coupon.validUntil.getTime() <= Date.now()) {
      throw new BadRequestException({ message: 'This coupon has expired', code: 'COUPON_EXPIRED' });
    }
    if (coupon.maxRedemptions != null && coupon.redemptions >= coupon.maxRedemptions) {
      throw new BadRequestException({ message: 'This coupon has reached its redemption limit', code: 'COUPON_EXHAUSTED' });
    }
    if (coupon.planKeys.length > 0 && !coupon.planKeys.includes(planId)) {
      throw new BadRequestException({ message: 'This coupon does not apply to the selected plan', code: 'COUPON_NOT_APPLICABLE' });
    }
    if (coupon.amountOff != null && coupon.currency && coupon.currency.toUpperCase() !== currency) {
      throw new BadRequestException({
        message: `This coupon is only valid for payments in ${coupon.currency.toUpperCase()}`,
        code: 'COUPON_CURRENCY_MISMATCH',
      });
    }
    return coupon;
  }

  /** Discount (minor units) the coupon gives on `amount`. */
  discountFor(coupon: Pick<Coupon, 'percentOff' | 'amountOff'>, amount: number): number {
    if (amount <= 0) return 0;
    if (coupon.percentOff != null) return Math.min(amount, Math.round((amount * coupon.percentOff) / 100));
    if (coupon.amountOff != null) return Math.min(amount, coupon.amountOff);
    return 0;
  }

  /** Counts one redemption; fails if the cap was reached concurrently. */
  async redeem(coupon: Coupon): Promise<void> {
    const res = await this.prisma.coupon.updateMany({
      // Optimistic: succeeds only if nobody redeemed since check() saw the count below the cap.
      where: coupon.maxRedemptions != null ? { id: coupon.id, redemptions: coupon.redemptions } : { id: coupon.id },
      data: { redemptions: { increment: 1 } },
    });
    if (res.count !== 1) {
      throw new ConflictException({ message: 'This coupon has reached its redemption limit', code: 'COUPON_EXHAUSTED' });
    }
  }

  /** Coupon still usable for renewals (no redemption counted). */
  async stillValid(code: string | null, planId: string, currency: string): Promise<Coupon | null> {
    if (!code) return null;
    try {
      const c = await this.prisma.coupon.findUnique({ where: { code } });
      if (!c || !c.active || (c.validUntil && c.validUntil.getTime() <= Date.now())) return null;
      if (c.planKeys.length > 0 && !c.planKeys.includes(planId)) return null;
      if (c.amountOff != null && c.currency && c.currency.toUpperCase() !== currency) return null;
      return c;
    } catch {
      return null;
    }
  }
}
