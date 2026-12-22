import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { CreditCard, Download, FileSpreadsheet } from "lucide-react";
import { ErrorState, KeyValue, StatusBadge, formatDate, formatDateTime } from "@/shared";
import { useInvoice, useInvoiceDownload } from "@/features/foundation/billing/services/api";
import { formatMoney, type Invoice } from "@/features/foundation/billing/models/types";

/** Invoice detail: status, line items, totals, payments and receipt downloads. */
export function InvoiceSheet({ id, onClose, onPay }: { id: string | null; onClose: () => void; onPay?: (i: Invoice) => void }) {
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
              <div className="overflow-x-auto overscroll-x-contain">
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
              </div>
              {data.payments.length > 0 && (
                <div className="grid gap-2">
                  <h3 className="text-sm font-bold">Payments</h3>
                  {data.payments.map((p) => (
                    <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm">
                      <div className="min-w-0">
                        <p className="font-semibold">{p.methodLabel ?? p.provider}</p>
                        <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                          {formatDateTime(p.createdAt)}
                          {p.providerRef ? ` · Ref ${p.providerRef}` : ""}
                        </p>
                      </div>
                      <span className="shrink-0 tabular-nums">{formatMoney(p.amount, p.currency)}</span>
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
