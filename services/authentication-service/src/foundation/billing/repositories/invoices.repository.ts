import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service.js';
import { pageArgs } from '../../../common/http/pagination.js';
import type { BillingAccount, Invoice, Payment, Prisma } from '../../../generated/prisma/client.js';
import type { ListInvoicesQueryDto } from '../dto/billing.dto.js';

export type { Invoice, Payment } from '../../../generated/prisma/client.js';

export type PaymentWithInvoice = Payment & { invoice: { number: string } | null };

export type InvoiceCreateData = Omit<Prisma.InvoiceUncheckedCreateInput, 'lineItems'> & { lineItems: unknown };

/** Data access for invoices and payments, scoped by organization. */
@Injectable()
export class InvoicesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findPage(organizationId: string, q: ListInvoicesQueryDto): Promise<[Invoice[], number]> {
    const where: Prisma.InvoiceWhereInput = {
      organizationId,
      ...(q.status ? { status: q.status } : {}),
      ...(q.search ? { number: { contains: q.search.toUpperCase() } } : {}),
    };
    return Promise.all([
      this.prisma.invoice.findMany({ where, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.invoice.count({ where }),
    ]);
  }

  findInOrganization(organizationId: string, id: string): Promise<Invoice | null> {
    return this.prisma.invoice.findFirst({ where: { id, organizationId } });
  }

  findById(id: string): Promise<Invoice | null> {
    return this.prisma.invoice.findUnique({ where: { id } });
  }

  /** Newest open invoice issued for the period that started at `periodStart` or later. */
  findOpenSince(organizationId: string, periodStart: Date): Promise<Invoice | null> {
    return this.prisma.invoice.findFirst({
      where: { organizationId, status: 'OPEN', periodStart: { gte: periodStart } },
      orderBy: { createdAt: 'desc' },
    });
  }

  countOverdue(organizationId: string, now: Date): Promise<number> {
    return this.prisma.invoice.count({ where: { organizationId, status: 'OPEN', dueAt: { lt: now } } });
  }

  countWithNumberPrefix(prefix: string): Promise<number> {
    return this.prisma.invoice.count({ where: { number: { startsWith: prefix } } });
  }

  create(data: InvoiceCreateData): Promise<Invoice> {
    return this.prisma.invoice.create({ data: { ...data, lineItems: data.lineItems as Prisma.InputJsonValue } });
  }

  update(id: string, data: Prisma.InvoiceUncheckedUpdateInput): Promise<Invoice> {
    return this.prisma.invoice.update({ where: { id }, data });
  }

  paymentsForInvoice(invoiceId: string): Promise<Payment[]> {
    return this.prisma.payment.findMany({ where: { invoiceId }, orderBy: { createdAt: 'desc' } });
  }

  findPaymentsPage(organizationId: string, q: { page: number; pageSize: number; search?: string }): Promise<[PaymentWithInvoice[], number]> {
    const where: Prisma.PaymentWhereInput = {
      organizationId,
      ...(q.search
        ? { OR: [{ providerRef: { contains: q.search } }, { methodLabel: { contains: q.search, mode: 'insensitive' as const } }] }
        : {}),
    };
    return Promise.all([
      this.prisma.payment.findMany({ where, include: { invoice: { select: { number: true } } }, orderBy: { createdAt: 'desc' }, ...pageArgs(q) }),
      this.prisma.payment.count({ where }),
    ]);
  }

  findPaymentByReference(organizationId: string, provider: string, providerRef: string): Promise<Payment | null> {
    return this.prisma.payment.findFirst({ where: { organizationId, provider, providerRef } });
  }

  createPayment(data: Prisma.PaymentUncheckedCreateInput): Promise<Payment> {
    return this.prisma.payment.create({ data });
  }

  organizationName(organizationId: string): Promise<{ name: string } | null> {
    return this.prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } });
  }

  billingAccount(organizationId: string): Promise<BillingAccount | null> {
    return this.prisma.billingAccount.findUnique({ where: { organizationId } });
  }
}
