import { PrismaService } from '#app/prisma/prisma.service.js';
import type { PaymentTransaction, Prisma } from '#app/prisma/generated/prisma/client.js';
import { pageArgs } from '#app/dto/common/pagination.js';

export type { PaymentTransaction } from '#app/prisma/generated/prisma/client.js';

/** The gateway payment trail. Reads for customers are always scoped by organization. */
export class PaymentTransactionsRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.PaymentTransactionUncheckedCreateInput): Promise<PaymentTransaction> {
    return this.prisma.paymentTransaction.create({ data });
  }

  findByEventId(eventId: string): Promise<PaymentTransaction | null> {
    return this.prisma.paymentTransaction.findUnique({ where: { eventId } });
  }

  /** The checkout this server opened for a gateway subscription: it says whose it is and for which plan. */
  findCheckout(razorpaySubscriptionId: string): Promise<PaymentTransaction | null> {
    return this.prisma.paymentTransaction.findFirst({ where: { razorpaySubscriptionId, eventType: 'checkout.created' } });
  }

  findPayment(organizationId: string, razorpayPaymentId: string): Promise<PaymentTransaction | null> {
    return this.prisma.paymentTransaction.findFirst({ where: { organizationId, razorpayPaymentId } });
  }

  page(organizationId: string, q: { page: number; pageSize: number }) {
    const where = { organizationId };
    return Promise.all([
      this.prisma.paymentTransaction.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.paymentTransaction.count({ where }),
    ]);
  }
}
