import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { DomainEventsService } from '#common/services/events/domain-events.service.js';
import { paginated } from '#common/controllers/http/pagination.js';
import { toCsv } from '#common/controllers/http/csv.js';
import { isUniqueViolation } from '#prisma/prisma-errors.js';
import { AuditService } from '#modules/foundation/audit/services/audit.service.js';
import { InvoicesRepository, type Invoice, type Payment } from '../models/repositories/invoices.repository.js';
import { PaymentMethodsRepository } from '../models/repositories/payment-methods.repository.js';
import type { ListInvoicesQueryDto, RecordPaymentDto } from '../models/dto/billing.dto.js';

const MODULE = 'billing';
/** Manual invoices are due this many days after issue. */
export const INVOICE_DUE_DAYS = 14;

export interface InvoiceLine {
  description: string;
  quantity: number;
  /** Minor units (negative for credits) */
  unitAmount: number;
  amount: number;
}

export interface IssueInvoiceInput {
  currency: string;
  lineItems: InvoiceLine[];
  discount: number;
  periodStart: Date;
  periodEnd: Date;
  /** Mark paid straight away (nothing to collect) */
  paid?: boolean;
}

export function toInvoiceView(i: Invoice) {
  return {
    id: i.id,
    number: i.number,
    status: i.status,
    currency: i.currency,
    subtotal: i.subtotal,
    discount: i.discount,
    tax: i.tax,
    total: i.total,
    periodStart: i.periodStart,
    periodEnd: i.periodEnd,
    dueAt: i.dueAt ?? null,
    paidAt: i.paidAt ?? null,
    createdAt: i.createdAt,
  };
}

export function toPaymentView(p: Payment & { invoice?: { number: string } | null }) {
  return {
    id: p.id,
    invoiceId: p.invoiceId ?? null,
    invoiceNumber: p.invoice?.number ?? null,
    amount: p.amount,
    currency: p.currency,
    status: p.status,
    methodLabel: p.methodLabel ?? null,
    provider: p.provider,
    providerRef: p.providerRef ?? null,
    failureReason: p.failureReason ?? null,
    createdAt: p.createdAt,
  };
}

/** "$1,234.50" / "₹1,999.00" from minor units. */
export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(minor / 100);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Invoices, receipts and payments. Invoices are immutable once issued, except status changes. */
@Injectable()
export class InvoicesService {
  constructor(
    private readonly repo: InvoicesRepository,
    private readonly paymentMethods: PaymentMethodsRepository,
    private readonly audit: AuditService,
    private readonly events: DomainEventsService,
  ) {}

  async list(organizationId: string, q: ListInvoicesQueryDto) {
    const [rows, total] = await this.repo.findPage(organizationId, q);
    return paginated(rows.map(toInvoiceView), total, q);
  }

  async get(organizationId: string, id: string) {
    const invoice = await this.require(organizationId, id);
    const payments = await this.repo.paymentsForInvoice(id);
    return {
      ...toInvoiceView(invoice),
      lineItems: (invoice.lineItems as unknown as InvoiceLine[]) ?? [],
      payments: payments.map((p) => toPaymentView({ ...p, invoice: { number: invoice.number } })),
    };
  }

  async payments(organizationId: string, q: { page: number; pageSize: number; search?: string }) {
    const [rows, total] = await this.repo.findPaymentsPage(organizationId, q);
    return paginated(rows.map(toPaymentView), total, q);
  }

  /** Issues an invoice with a sequential, human number (WN-<year>-000001). */
  async issue(organizationId: string, input: IssueInvoiceInput): Promise<Invoice> {
    const subtotal = Math.max(0, input.lineItems.reduce((t, l) => t + l.amount, 0));
    const discount = Math.min(subtotal, Math.max(0, input.discount));
    const total = subtotal - discount;
    const now = new Date();
    const paid = input.paid || total === 0;
    const prefix = `WN-${now.getUTCFullYear()}-`;
    for (let attempt = 0; attempt < 5; attempt++) {
      const seq = (await this.repo.countWithNumberPrefix(prefix)) + 1 + attempt;
      try {
        const invoice = await this.repo.create({
          organizationId,
          number: `${prefix}${String(seq).padStart(6, '0')}`,
          status: paid ? 'PAID' : 'OPEN',
          currency: input.currency,
          subtotal,
          discount,
          tax: 0,
          total,
          lineItems: input.lineItems,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          dueAt: paid ? null : new Date(now.getTime() + INVOICE_DUE_DAYS * 86_400_000),
          paidAt: paid ? now : null,
        });
        await this.audit.created(MODULE, 'Invoice', toInvoiceView(invoice), organizationId);
        this.events.publish('billing.invoice_created', organizationId, { id: invoice.id, number: invoice.number, total, currency: input.currency }, {
          target: { type: 'invoice', id: invoice.id },
        });
        return invoice;
      } catch (err) {
        if (!isUniqueViolation(err)) throw err;
      }
    }
    throw new ConflictException({ message: 'Could not allocate an invoice number, please retry', code: 'INVOICE_NUMBER_CONFLICT' });
  }

  /** Voids an unpaid invoice (e.g. replaced by a plan change). */
  async void(organizationId: string, invoice: Invoice): Promise<void> {
    if (invoice.status !== 'OPEN' && invoice.status !== 'DRAFT') return;
    const after = await this.repo.update(invoice.id, { status: 'VOID', dueAt: null });
    await this.audit.updated(MODULE, 'Invoice', toInvoiceView(invoice), toInvoiceView(after), organizationId);
  }

  /**
   * Records an offline payment (bank transfer, cheque, PO) against an open invoice. Manual billing only:
   * gateway payments are recorded by the gateway.
   */
  async recordPayment(organizationId: string, id: string, dto: RecordPaymentDto, provider: string) {
    if (provider !== 'manual') {
      throw new BadRequestException({ message: 'Payments are collected by the payment gateway', code: 'MANUAL_PAYMENTS_ONLY' });
    }
    const invoice = await this.require(organizationId, id);
    if (invoice.status !== 'OPEN') {
      throw new ConflictException({ message: `Invoice ${invoice.number} is ${invoice.status.toLowerCase()}, not open`, code: 'INVOICE_NOT_OPEN' });
    }
    const method = dto.paymentMethodId
      ? await this.paymentMethods.findInOrganization(organizationId, dto.paymentMethodId)
      : await this.paymentMethods.findDefault(organizationId);
    if (dto.paymentMethodId && !method) {
      throw new NotFoundException({ message: 'Payment method not found', code: 'PAYMENT_METHOD_NOT_FOUND' });
    }
    const now = new Date();
    const payment = await this.repo.createPayment({
      organizationId,
      invoiceId: invoice.id,
      amount: invoice.total,
      currency: invoice.currency,
      status: 'SUCCEEDED',
      methodLabel: method ? methodLabel(method) : 'Bank transfer',
      provider: 'manual',
      providerRef: dto.reference ?? null,
    });
    const after = await this.repo.update(invoice.id, { status: 'PAID', paidAt: now });
    await this.audit.created(MODULE, 'Payment', toPaymentView(payment), organizationId);
    await this.audit.updated(MODULE, 'Invoice', toInvoiceView(invoice), toInvoiceView(after), organizationId);
    this.events.publish('billing.invoice_paid', organizationId, { id: invoice.id, number: invoice.number, total: invoice.total }, {
      target: { type: 'invoice', id: invoice.id },
    });
    return this.get(organizationId, id);
  }

  /** Records a payment collected by a gateway checkout against the invoice it settled. */
  async recordGatewayPayment(
    organizationId: string,
    invoice: Invoice | null,
    provider: string,
    paid: { amount: number; reference: string; methodLabel: string | null },
  ): Promise<void> {
    const payment = await this.repo.createPayment({
      organizationId,
      invoiceId: invoice?.id ?? null,
      amount: paid.amount,
      currency: invoice?.currency ?? 'USD',
      status: 'SUCCEEDED',
      methodLabel: paid.methodLabel ?? (provider === 'stripe' ? 'Stripe Checkout' : 'Razorpay'),
      provider,
      providerRef: paid.reference,
    });
    await this.audit.created(MODULE, 'Payment', toPaymentView(payment), organizationId);
    if (invoice) {
      this.events.publish('billing.invoice_paid', organizationId, { id: invoice.id, number: invoice.number, total: invoice.total }, {
        target: { type: 'invoice', id: invoice.id },
      });
    }
  }

  /** Receipt as a standalone HTML document or a CSV of its lines. */
  async render(organizationId: string, id: string, format: 'html' | 'csv') {
    const invoice = await this.get(organizationId, id);
    const [org, account] = await Promise.all([
      this.repo.organizationName(organizationId),
      this.repo.billingAccount(organizationId),
    ]);
    const money = (n: number) => formatMoney(n, invoice.currency);
    if (format === 'csv') {
      const dec = (n: number) => (n / 100).toFixed(2);
      type Row = { description: string; quantity: number | ''; unitAmount: string; amount: string };
      const rows: Row[] = [
        ...invoice.lineItems.map((l) => ({ description: l.description, quantity: l.quantity, unitAmount: dec(l.unitAmount), amount: dec(l.amount) })),
        { description: 'Subtotal', quantity: '', unitAmount: '', amount: dec(invoice.subtotal) },
        { description: 'Discount', quantity: '', unitAmount: '', amount: dec(invoice.discount) },
        { description: 'Tax', quantity: '', unitAmount: '', amount: dec(invoice.tax) },
        { description: 'Total', quantity: '', unitAmount: '', amount: dec(invoice.total) },
      ];
      return {
        filename: `${invoice.number}.csv`,
        contentType: 'text/csv; charset=utf-8',
        body: toCsv(rows, [
          { header: 'Description', value: (r) => r.description },
          { header: 'Quantity', value: (r) => r.quantity },
          { header: `Unit price (${invoice.currency})`, value: (r) => r.unitAmount },
          { header: `Amount (${invoice.currency})`, value: (r) => r.amount },
        ]),
      };
    }
    const billTo = [
      account?.companyName ?? org?.name,
      account?.addressLine1,
      account?.addressLine2,
      [account?.city, account?.region, account?.postalCode].filter(Boolean).join(', '),
      account?.country,
      account?.taxId ? `Tax ID: ${account.taxId}` : null,
      account?.billingEmail,
    ].filter((v): v is string => !!v);
    const lines = invoice.lineItems
      .map((l) => `<tr><td>${esc(l.description)}</td><td class="n">${l.quantity}</td><td class="n">${money(l.unitAmount)}</td><td class="n">${money(l.amount)}</td></tr>`)
      .join('');
    const body = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>${esc(invoice.number)}</title>
<style>
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#0f172a;max-width:760px;margin:40px auto;padding:0 24px}
h1{font-size:22px;margin:0}.muted{color:#64748b}table{width:100%;border-collapse:collapse;margin-top:24px}
th,td{padding:10px 8px;border-bottom:1px solid #e2e8f0;text-align:left;font-size:14px}.n{text-align:right}
.tot td{border:0;padding:4px 8px}.grand td{font-weight:700;font-size:16px}.badge{display:inline-block;padding:2px 10px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:600}
header{display:flex;justify-content:space-between;align-items:flex-start;gap:24px}
</style></head><body>
<header><div><h1><img alt="GAVOX AI" width="170" src="data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjM0NCAxNjUgMjQ3NSA1NjAiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0iR0FWT1ggQUkiPgo8ZGVmcz4KICA8bGluZWFyR3JhZGllbnQgaWQ9Im5hdnkiIHgyPSIwLjI1IiB5Mj0iMSI+PHN0b3Agc3RvcC1jb2xvcj0iIzAwMjQ2MiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwMGUzNiIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJibHVlIiB4Mj0iMCIgeTI9IjEiPjxzdG9wIHN0b3AtY29sb3I9IiMwMGJhZmYiLz48c3RvcCBvZmZzZXQ9Ii41MiIgc3RvcC1jb2xvcj0iIzAwNjZmZiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwMzFkOCIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJhcmMiIHgyPSIuOTUiIHkyPSIuMzUiPjxzdG9wIHN0b3AtY29sb3I9IiMwMDI4ZGUiLz48c3RvcCBvZmZzZXQ9Ii41MiIgc3RvcC1jb2xvcj0iIzAwOGFmZiIvPjxzdG9wIG9mZnNldD0iMSIgc3RvcC1jb2xvcj0iIzAwZDlmZiIvPjwvbGluZWFyR3JhZGllbnQ+CiAgPGxpbmVhckdyYWRpZW50IGlkPSJjdXAiIHgyPSIuMzIiIHkyPSIxIj48c3RvcCBzdG9wLWNvbG9yPSIjMDA2NmZmIi8+PHN0b3Agb2Zmc2V0PSIuMTciIHN0b3AtY29sb3I9IiMwMDQ2YWMiLz48c3RvcCBvZmZzZXQ9IjEiIHN0b3AtY29sb3I9IiMwMDEwM2UiLz48L2xpbmVhckdyYWRpZW50Pgo8L2RlZnM+CjxnIGZpbGw9Im5vbmUiIHN0cm9rZS1saW5lY2FwPSJyb3VuZCI+CiAgPHBhdGggc3Ryb2tlPSJ1cmwoI25hdnkpIiBzdHJva2Utd2lkdGg9IjI3IiBkPSJNNDA2IDQxOWEyMjIgMjE4IDAgMCAxIDQ0NCAwTTg0MSA1MzFRNzkwIDY4MiA2NjEgNjc5Ii8+CiAgPHBhdGggc3Ryb2tlPSJ1cmwoI2N1cCkiIHN0cm9rZS13aWR0aD0iNDQiIGQ9Ik00NzggMjczUTYyNyAxNDIgNzc4IDI3MSIvPgogIDxwYXRoIGZpbGw9InVybCgjY3VwKSIgZD0iTTQ0MyA0MjFDNDQzIDM3MCAzNTIgMzkzIDM1MiA0NTFWNTAwQzM1MiA1NjQgNDQzIDU4NCA0NDMgNTM0WiBNODEyIDQyMUM4MTIgMzcwIDkwMyAzOTMgOTAzIDQ1MVY1MDBDOTAzIDU2NCA4MTIgNTg0IDgxMiA1MzRaIi8+CiAgPHJlY3QgeD0iNTc0IiB5PSI2NDciIHdpZHRoPSIxMTciIGhlaWdodD0iNjMiIHJ4PSIzMSIgZmlsbD0idXJsKCNjdXApIi8+CiAgPHBhdGggZmlsbD0idXJsKCNhcmMpIiBkPSJNNzY4IDMzOUExNzggMTc4IDAgMSAwIDYzMCA2MzBMNjMwIDU3MUExMjIgMTIyIDAgMSAxIDcyNyAzNzhaIi8+CiAgPHBhdGggZmlsbD0idXJsKCNibHVlKSIgZD0iTTQ1MCA0NTFDNDU1IDU4NiA2ODIgNjI1IDc1MSA0OTFINzI1VjQzN0g4MDFWNTUyUTc4MSA1OTIgNzUxIDYxM1Y1NzVDNjQzIDY4NCA0NTAgNjIyIDQ1MCA0NTFaIi8+CiAgPHBhdGggc3Ryb2tlPSIjMDAxYjU0IiBzdHJva2Utd2lkdGg9IjIxIiBkPSJNNTYwIDQyOVY0NzdNNTkyIDQwOVY0OThNNjYxIDQwOVY0OThNNjk0IDQyOVY0NzciLz4KICA8cGF0aCBzdHJva2U9IiMwMGQ5ZmYiIHN0cm9rZS13aWR0aD0iMjMiIGQ9Ik02MjcgMzgxVjUyMSIvPgo8L2c+PGcgdHJhbnNmb3JtPSJ0cmFuc2xhdGUoODQ1IC05NTUpIHNjYWxlKDEuNjgpIj48ZyBmaWxsPSJ1cmwoI25hdnkpIiBmaWxsLXJ1bGU9ImV2ZW5vZGQiPgogIDxwYXRoIGQ9Ik0yNjAgNzg3QTkwIDkwIDAgMSAwIDI3MCA4MjFIMTgzVjg1NEgyMjlBNTEgNTMgMCAxIDEgMjI3IDgwNVoiLz4KICA8cGF0aCBkPSJNMjYxIDkyMkwzMzIgNzQ5SDM3NEw0NDcgOTIySDQwNUwzOTAgODg2SDMxNkwzMDIgOTIyWk0zMjkgODUySDM3N0wzNTMgNzk0WiIvPgogIDxwYXRoIGQ9Ik00MTEgNzQ5SDQ1M0w0OTQgODY1TDUzNiA3NDlINTc3TDUxMSA5MjJINDc0WiIvPgogIDxwYXRoIGQ9Ik01NzEgODM1YTg5IDkwIDAgMSAwIDE3OCAwYTg5IDkwIDAgMSAwLTE3OCAwTTYxMCA4MzVhNTAgNTQgMCAxIDAgMTAwIDBhNTAgNTQgMCAxIDAtMTAwIDAiLz4KICA8cGF0aCBkPSJNNzQwIDc0OUg3ODdMODIxIDgwMEw4NTUgNzQ5SDkwMEw4NDMgODMxTDkwNSA5MjJIODU5TDgyMCA4NjRMNzgyIDkyMkg3MzhMNzk5IDgzMloiLz4KICA8cGF0aCBmaWxsPSJ1cmwoI2JsdWUpIiBkPSJNOTMyIDkyMkwxMDA0IDc0OUgxMDQ3TDExMTggOTIySDEwNzdMMTA2MiA4ODdIOTg5TDk3MyA5MjJaTTEwMDEgODU0SDEwNTBMMTAyNiA3OTVaTTExMjMgNzQ5SDExNjRWOTIySDExMjNaIi8+CjwvZz48L2c+Cjwvc3ZnPg=="></h1><p class="muted">${invoice.status === 'PAID' ? 'Receipt' : 'Invoice'} ${esc(invoice.number)}</p></div>
<div style="text-align:right"><span class="badge">${esc(invoice.status)}</span><p class="muted">Issued ${day(invoice.createdAt)}${invoice.dueAt ? `<br>Due ${day(invoice.dueAt)}` : ''}${invoice.paidAt ? `<br>Paid ${day(invoice.paidAt)}` : ''}</p></div></header>
<p><strong>Billed to</strong><br>${billTo.map(esc).join('<br>')}</p>
<p class="muted">Service period ${day(invoice.periodStart)} – ${day(invoice.periodEnd)}</p>
<table><thead><tr><th>Description</th><th class="n">Qty</th><th class="n">Unit price</th><th class="n">Amount</th></tr></thead><tbody>${lines}</tbody></table>
<table class="tot"><tbody>
<tr><td class="n">Subtotal</td><td class="n" style="width:140px">${money(invoice.subtotal)}</td></tr>
<tr><td class="n">Discount</td><td class="n">−${money(invoice.discount)}</td></tr>
<tr><td class="n">Tax</td><td class="n">${money(invoice.tax)}</td></tr>
<tr class="grand"><td class="n">Total (${esc(invoice.currency)})</td><td class="n">${money(invoice.total)}</td></tr>
</tbody></table>
</body></html>`;
    return { filename: `${invoice.number}.html`, contentType: 'text/html; charset=utf-8', body };
  }

  private async require(organizationId: string, id: string): Promise<Invoice> {
    const invoice = await this.repo.findInOrganization(organizationId, id);
    if (!invoice) throw new NotFoundException({ message: 'Invoice not found', code: 'INVOICE_NOT_FOUND' });
    return invoice;
  }
}

export function methodLabel(m: { type: string; brand: string | null; last4: string | null }): string {
  const name = m.type === 'card' ? (m.brand ? m.brand[0]!.toUpperCase() + m.brand.slice(1) : 'Card') : m.type === 'upi' ? 'UPI' : 'Bank account';
  return m.last4 ? `${name} •••• ${m.last4}` : name;
}
