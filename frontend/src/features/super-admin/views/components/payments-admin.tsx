import * as React from "react";
import { Alert, Badge, Button, Card, Skeleton } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { formatDateTime } from "@/shared";
import { useAdminPayments } from "@/features/super-admin/services/api";

const PAGE_SIZE = 25;
const money = (minor: number, currency: string) => {
  try {
    return new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toLocaleString()}`;
  }
};
const tone = (status: string) => {
  const s = status.toUpperCase();
  if (/(SUCCESS|SUCCEEDED|PAID|CAPTURED|COMPLETED)/.test(s)) return "success" as const;
  if (/(FAIL|REFUND|CANCEL)/.test(s)) return "destructive" as const;
  return "soft" as const;
};
const statusLabel = (status: string) => {
  const s = status.toUpperCase();
  if (s === "CREATED" || s === "PENDING") return "Pending";
  if (/(SUCCESS|SUCCEEDED|PAID|CAPTURED|COMPLETED)/.test(s)) return "Success";
  if (/(FAIL)/.test(s)) return "Failed";
  if (/(CANCEL)/.test(s)) return "Cancelled";
  return status;
};

/** Payment history of every organization, newest first. */
export function PaymentsAdmin() {
  const [page, setPage] = React.useState(1);
  const { data, isLoading, isFetching, error } = useAdminPayments(page, PAGE_SIZE);
  const pages = data ? Math.max(1, Math.ceil(data.total / (data.pageSize || PAGE_SIZE))) : 1;

  if (error && !data) {
    return <Alert variant="destructive" title="Couldn't load payments">{error instanceof ApiError ? error.message : "Refresh to try again."}</Alert>;
  }
  if (isLoading || !data) return <Skeleton className="h-64 rounded-2xl" />;

  return (
    <div className="space-y-3">
      <Card className="overflow-x-auto overscroll-x-contain bg-white p-4">
        <table className="w-full min-w-[56rem] text-left text-sm" aria-busy={isFetching}>
          <thead className="border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="py-2 pr-4">Organization</th>
              <th className="py-2 pr-4">Payment Date</th>
              <th className="py-2 pr-4">Plan</th>
              <th className="py-2 pr-4">Amount</th>
              <th className="py-2 pr-4">Razorpay Payment ID</th>
              <th className="py-2 pr-4">Status</th>
              <th className="py-2">Invoice Number</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.items.map((p) => (
              <tr key={p.id} className="hover:bg-slate-50">
                <td className="py-2.5 pr-4 font-semibold">{p.organization?.name ?? "—"}</td>
                <td className="py-2.5 pr-4 text-slate-500">{formatDateTime(p.timestamp)}</td>
                <td className="py-2.5 pr-4">{p.planName ?? "—"}</td>
                <td className="py-2.5 pr-4 font-semibold tabular-nums">{money(p.amount, p.currency || "INR")}</td>
                <td className="py-2.5 pr-4 font-mono text-xs">{p.razorpayPaymentId ?? "—"}</td>
                <td className="py-2.5 pr-4"><Badge variant={tone(p.status)}>{statusLabel(p.status)}</Badge></td>
                <td className="py-2.5 font-mono text-xs">{p.invoiceNumber ?? "—"}</td>
              </tr>
            ))}
            {data.items.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">No payments yet.</td>
              </tr>
            )}
          </tbody>
        </table>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-slate-600">
        <span>
          {data.total} payment{data.total === 1 ? "" : "s"} · page {page} of {pages}
        </span>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" disabled={page <= 1 || isFetching} onClick={() => setPage((n) => Math.max(1, n - 1))}>
            Previous
          </Button>
          <Button size="sm" variant="outline" disabled={page >= pages || isFetching} onClick={() => setPage((n) => n + 1)}>
            Next
          </Button>
        </div>
      </div>
    </div>
  );
}
