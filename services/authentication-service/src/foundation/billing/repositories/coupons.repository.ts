import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import type { Coupon } from '../../../generated/prisma/client.js';

export type { Coupon } from '../../../generated/prisma/client.js';

/** Data access for platform-wide promotion codes. */
@Injectable()
export class CouponsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByCode(code: string): Promise<Coupon | null> {
    return this.prisma.coupon.findUnique({ where: { code } });
  }

  /**
   * Counts one redemption. Optimistic: when the coupon is capped, succeeds only if nobody redeemed
   * since `coupon` was read. Returns the number of rows updated (1 on success).
   */
  async incrementRedemptions(coupon: Pick<Coupon, 'id' | 'maxRedemptions' | 'redemptions'>): Promise<number> {
    const res = await this.prisma.coupon.updateMany({
      where: coupon.maxRedemptions != null ? { id: coupon.id, redemptions: coupon.redemptions } : { id: coupon.id },
      data: { redemptions: { increment: 1 } },
    });
    return res.count;
  }
}
