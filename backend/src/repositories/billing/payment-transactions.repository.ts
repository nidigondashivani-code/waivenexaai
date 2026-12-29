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

  /** The Stripe Checkout row this server opened (keyed by the Checkout Session id). */
  findStripeCheckout(organizationId: string, sessionId: string): Promise<PaymentTransaction | null> {
    return this.prisma.paymentTransaction.findFirst({
      where: { organizationId, provider: 'stripe', razorpaySubscriptionId: sessionId, eventType: 'stripe.checkout.created' },
    });
  }

  /** Recent open Stripe Checkout rows that have not yet been marked paid/failed/cancelled. */
  findOpenStripeCheckouts(organizationId: string): Promise<PaymentTransaction[]> {
    return this.prisma.paymentTransaction.findMany({
      where: { organizationId, provider: 'stripe', eventType: 'stripe.checkout.created', status: 'CREATED' },
      orderBy: { createdAt: 'desc' },
      take: 5,
    });
  }

  update(id: string, data: Prisma.PaymentTransactionUncheckedUpdateInput): Promise<PaymentTransaction> {
    return this.prisma.paymentTransaction.update({ where: { id }, data });
  }

  findPayment(organizationId: string, razorpayPaymentId: string): Promise<PaymentTransaction | null> {
    return this.prisma.paymentTransaction.findFirst({ where: { organizationId, razorpayPaymentId } });
  }

  /** Invoice numbers of gateway payments, by the gateway's payment id. */
  async invoiceNumbers(paymentIds: string[]): Promise<Map<string, string>> {
    if (!paymentIds.length) return new Map();
    const rows = await this.prisma.payment.findMany({
      where: { providerRef: { in: paymentIds }, invoiceId: { not: null } },
      select: { providerRef: true, invoice: { select: { number: true } } },
    });
    return new Map(rows.flatMap((r) => (r.providerRef && r.invoice ? [[r.providerRef, r.invoice.number] as [string, string]] : [])));
  }

  /** Every organization's transactions (platform administrators). */
  pageAll(q: { page: number; pageSize: number }) {
    return Promise.all([
      this.prisma.paymentTransaction.findMany({ orderBy: { createdAt: 'desc' }, include: { organization: { select: { id: true, name: true } } }, ...pageArgs(q) }),
      this.prisma.paymentTransaction.count(),
    ]);
  }

  /** A checkout opened since `since` whose payment has not arrived yet. */
  async openCheckout(organizationId: string, since: Date): Promise<PaymentTransaction | null> {
    const checkout = await this.prisma.paymentTransaction.findFirst({
      where: { organizationId, eventType: { in: ['checkout.created', 'stripe.checkout.created'] }, createdAt: { gte: since } },
      orderBy: { createdAt: 'desc' },
    });
    if (!checkout?.razorpaySubscriptionId) return null;
    const settled = await this.prisma.paymentTransaction.findFirst({
      where: { organizationId, razorpaySubscriptionId: checkout.razorpaySubscriptionId, status: { in: ['CAPTURED', 'ACTIVE', 'FAILED', 'CANCELLED'] } },
    });
    return settled ? null : checkout;
  }

  page(organizationId: string, q: { page: number; pageSize: number }) {
    const where = { organizationId };
    return Promise.all([
      this.prisma.paymentTransaction.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.paymentTransaction.count({ where }),
    ]);
  }
}
