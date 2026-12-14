"use client";

import * as React from "react";
import { z } from "zod";
import { Alert, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui-components";
import { CreditCard, Download, FileSpreadsheet, FileText } from "lucide-react";
import {
  DataTable,
  ErrorState,
  FormDialog,
  KeyValue,
  SectionCard,
  StatusBadge,
  formatDate,
  formatDateTime,
  useCan,
  useListState,
  type DataTableColumn,
} from "../../shared";
import { useBillingMutations, useBillingOverview, useInvoice, useInvoiceDownload, useInvoices, usePaymentMethods, usePayments } from "../api";
import { formatMoney, type Invoice, type Payment } from "../types";

const payment = z.object({ paymentMethodId: z.string().nullable(), reference: z.string().trim().max(120, "Keep the reference under 120 characters") });

/** Invoices with receipts (HTML / CSV) and offline payment recording, plus the payment history. */
export function InvoicesTab() {
  const list = useListState({ pageSize: 10 });
  const invoices = useInvoices(list.query);
  const [openId, setOpenId] = React.useState<string | null>(null);
  const [paying, setPaying] = React.useState<Invoice | null>(null);
  const download = useInvoiceDownload();
  const canManage = useCan("billing:manage");
  const manual = useBillingOverview().data?.provider.name === "manual";

  const columns: DataTableColumn<Invoice>[] = [
    { id: "number", header: "Invoice", cell: (i) => <span className="font-mono text-sm font-semibold">{i.number}</span> },
    { id: "status", header: "Status", cell: (i) => <StatusBadge status={i.status} /> },
    { id: "period", header: "Period", cell: (i) => <span className="text-sm">{`${formatDate(i.periodStart)} – ${formatDate(i.periodEnd)}`}</span>, hideOnMobile: true },
    { id: "createdAt", header: "Issued", cell: (i) => <span className="text-sm">{formatDate(i.createdAt)}</span>, hideOnMobile: true },
    {
      id: "due",
      header: "Due / paid",
      cell: (i) => <span className="text-sm">{i.paidAt ? `Paid ${formatDate(i.paidAt)}` : i.dueAt ? `Due ${formatDate(i.dueAt)}` : "—"}</span>,
      hideOnMobile: true,
    },
    { id: "total", header: "Total", cell: (i) => <span className="font-semibold tabular-nums">{formatMoney(i.total, i.currency)}</span>, className: "text-right", headerClassName: "text-right" },
  ];

  return (
    <div className="grid gap-6">
      <DataTable
        label="Invoices"
        columns={columns}
        rows={invoices.data?.items}
        total={invoices.data?.total}
        pageCount={invoices.data?.pageCount}
        getRowId={(i) => i.id}
        state={list.state}
        onStateChange={list.set}
        loading={invoices.isLoading}
        fetching={invoices.isFetching}
        error={invoices.error}
        onRetry={() => invoices.refetch()}
        searchPlaceholder="Search invoice number"
        filters={[
          {
            id: "status",
            label: "Statuses",
            options: [
              { value: "OPEN", label: "Open" },
              { value: "PAID", label: "Paid" },
              { value: "VOID", label: "Void" },
            ],
          },
        ]}
        onRowClick={(i) => setOpenId(i.id)}
        rowActions={[
          { label: "View details", icon: <FileText />, onSelect: (i) => setOpenId(i.id) },
          { label: "Download receipt (HTML)", icon: <Download />, onSelect: (i) => void download(i, "html") },
          { label: "Download CSV", icon: <FileSpreadsheet />, onSelect: (i) => void download(i, "csv") },
          { label: "Record payment", icon: <CreditCard />, separator: true, hidden: (i) => !(canManage && manual && i.status === "OPEN"), onSelect: (i) => setPaying(i) },
        ]}
        emptyState={<p className="p-8 text-center text-sm text-muted-foreground">No invoices yet. They appear here when you move to a paid plan.</p>}
      />
      <PaymentsCard />
      <InvoiceSheet id={openId} onClose={() => setOpenId(null)} onPay={canManage && manual ? setPaying : undefined} />
      <RecordPaymentDialog invoice={paying} onClose={() => setPaying(null)} />
    </div>
  );
}

function InvoiceSheet({ id, onClose, onPay }: { id: string | null; onClose: () => void; onPay?: (i: Invoice) => void }) {
  const { data, isLoading, error, refetch } = useInvoice(id);
  const download = useInvoiceDownload();
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>{data ? `Invoice ${data.number}` : "Invoice"}</SheetTitle>
          <SheetDescription>{data ? `Issued ${formatDate(data.createdAt)}` : "Loading…"}</SheetDescription>
        </SheetHeader>
        <div className="grid gap-5 px-6 pb-6">
          {isLoading ? (
            <Skeleton className="h-64 rounded-xl" />
          ) : error || !data ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : (
            <>
              <KeyValue
                items={[
                  { label: "Status", value: <StatusBadge status={data.status} /> },
                  { label: "Period", value: `${formatDate(data.periodStart)} – ${formatDate(data.periodEnd)}` },
                  { label: data.paidAt ? "Paid" : "Due", value: data.paidAt ? formatDateTime(data.paidAt) : data.dueAt ? formatDate(data.dueAt) : "—" },
                ]}
              />
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="py-2 font-semibold">Description</th>
                    <th className="py-2 text-right font-semibold">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {data.lineItems.map((l, i) => (
                    <tr key={i}>
                      <td className="py-2 pr-2">
                        {l.description}
                        {l.quantity !== 1 && <span className="text-muted-foreground"> × {l.quantity}</span>}
                      </td>
                      <td className="py-2 text-right tabular-nums">{formatMoney(l.amount, data.currency)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="text-sm">
                  <tr>
                    <td className="pt-3 text-muted-foreground">Subtotal</td>
                    <td className="pt-3 text-right tabular-nums">{formatMoney(data.subtotal, data.currency)}</td>
                  </tr>
                  {data.discount > 0 && (
                    <tr>
                      <td className="text-muted-foreground">Discount</td>
                      <td className="text-right tabular-nums text-success">−{formatMoney(data.discount, data.currency)}</td>
                    </tr>
                  )}
                  <tr className="font-bold">
                    <td className="pt-1">Total</td>
                    <td className="pt-1 text-right tabular-nums">{formatMoney(data.total, data.currency)}</td>
                  </tr>
                </tfoot>
              </table>
              {data.payments.length > 0 && (
                <div className="grid gap-2">
                  <h3 className="text-sm font-bold">Payments</h3>
                  {data.payments.map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm">
                      <div>
                        <p className="font-semibold">{p.methodLabel ?? p.provider}</p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(p.createdAt)}
                          {p.providerRef ? ` · Ref ${p.providerRef}` : ""}
                        </p>
                      </div>
                      <span className="tabular-nums">{formatMoney(p.amount, p.currency)}</span>
                    </div>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" leftIcon={<Download />} onClick={() => void download(data, "html")}>
                  Receipt (HTML)
                </Button>
                <Button variant="outline" size="sm" leftIcon={<FileSpreadsheet />} onClick={() => void download(data, "csv")}>
                  CSV
                </Button>
                {onPay && data.status === "OPEN" && (
                  <Button size="sm" leftIcon={<CreditCard />} onClick={() => onPay(data)}>
                    Record payment
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function RecordPaymentDialog({ invoice, onClose }: { invoice: Invoice | null; onClose: () => void }) {
  const methods = usePaymentMethods();
  const { recordPayment } = useBillingMutations();
  const options = (methods.data?.items ?? []).map((m) => ({ value: m.id, label: m.label + (m.isDefault ? " (default)" : "") }));
  return (
    <FormDialog
      open={!!invoice}
      onOpenChange={(o) => !o && onClose()}
      title={invoice ? `Record payment for ${invoice.number}` : "Record payment"}
      description={invoice ? `Mark ${formatMoney(invoice.total, invoice.currency)} as received by bank transfer, cheque or purchase order.` : undefined}
      submitLabel="Record payment"
      schema={payment}
      defaultValues={{ paymentMethodId: methods.data?.items.find((m) => m.isDefault)?.id ?? null, reference: "" }}
      fields={[
        {
          name: "paymentMethodId",
          label: "Paid with",
          type: "combobox",
          options,
          placeholder: options.length ? "Select a payment method" : "Bank transfer",
          description: options.length ? "Leave empty to record a bank transfer." : undefined,
        },
        { name: "reference", label: "Reference", type: "text", placeholder: "Bank transaction or PO number" },
      ]}
      onSubmit={(v) => recordPayment.mutateAsync({ invoice: invoice!, paymentMethodId: v.paymentMethodId ?? undefined, reference: v.reference || undefined })}
    />
  );
}

function PaymentsCard() {
  const list = useListState({ pageSize: 10 });
  const { data, isLoading, isFetching, error, refetch } = usePayments(list.query);
  const columns: DataTableColumn<Payment>[] = [
    { id: "createdAt", header: "Date", cell: (p) => <span className="text-sm">{formatDateTime(p.createdAt)}</span> },
    { id: "invoice", header: "Invoice", cell: (p) => <span className="font-mono text-sm">{p.invoiceNumber ?? "—"}</span> },
    { id: "method", header: "Method", cell: (p) => <span className="text-sm">{p.methodLabel ?? p.provider}</span>, hideOnMobile: true },
    { id: "status", header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
    { id: "amount", header: "Amount", cell: (p) => <span className="font-semibold tabular-nums">{formatMoney(p.amount, p.currency)}</span>, className: "text-right", headerClassName: "text-right" },
  ];
  return (
    <SectionCard title="Payment history" description="Every payment received for this organization.">
      {error && !data ? (
        <Alert variant="destructive" title="Couldn't load payments" />
      ) : (
        <DataTable
          label="Payments"
          columns={columns}
          rows={data?.items}
          total={data?.total}
          pageCount={data?.pageCount}
          getRowId={(p) => p.id}
          state={list.state}
          onStateChange={list.set}
          loading={isLoading}
          fetching={isFetching}
          error={error}
          onRetry={() => refetch()}
          searchPlaceholder="Search reference or method"
          emptyState={<p className="p-8 text-center text-sm text-muted-foreground">No payments yet.</p>}
        />
      )}
    </SectionCard>
  );
}
