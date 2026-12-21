import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { Link } from "@/shared/controllers/router";
import { cn } from "@wavenexa/ui";
import { useOrg, qk, useCan } from "@/shared";
import { request } from "@/services/api/client";

interface WalletSummary {
  planKey: string;
  planName?: string;
  allocatedCredits: number;
  purchasedCredits: number;
  totalCredits?: number;
  usedCredits: number;
  remainingCredits: number;
}

/**
 * Persistent credit balance widget in the dashboard topbar.
 * Visible on every Owner and Employee page and polls automatically for real-time updates.
 */
export function CreditBalanceWidget() {
  const { organizationId } = useOrg();
  const canBilling = useCan("billing:read");
  const [open, setOpen] = React.useState(false);

  const { data } = useQuery({
    queryKey: qk(organizationId, "credits", "balance"),
    queryFn: () => request<WalletSummary>("/credits/balance", { headers: { "x-organization-id": organizationId } }),
    enabled: !!organizationId,
    refetchInterval: 15_000,
    staleTime: 5_000,
  });

  if (!data) return null;

  const total = data.totalCredits ?? data.allocatedCredits + data.purchasedCredits;
  const remaining = data.remainingCredits;
  const low = remaining < 15;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors",
          low
            ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
            : "border-primary/20 bg-primary-soft/60 text-primary hover:bg-primary-soft",
        )}
        aria-label="AI Credits balance"
      >
        <Coins className="size-3.5 shrink-0" aria-hidden />
        <span className="hidden sm:inline">Credits:</span>
        <span className="tabular-nums">{remaining.toLocaleString("en-IN")}</span>
      </button>

      {open && (
        <div
          className="absolute right-0 z-50 mt-2 w-60 rounded-xl border border-border bg-card p-3.5 text-sm shadow-lg"
          onMouseLeave={() => setOpen(false)}
        >
          <p className="font-bold text-foreground">AI Credits</p>
          <dl className="mt-2.5 space-y-1.5 text-xs">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Total</dt>
              <dd className="font-semibold tabular-nums">{total.toLocaleString("en-IN")}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Used</dt>
              <dd className="font-semibold tabular-nums">{data.usedCredits.toLocaleString("en-IN")}</dd>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5">
              <dt className="font-medium text-foreground">Remaining</dt>
              <dd className={cn("font-bold tabular-nums", low ? "text-destructive" : "text-primary")}>
                {remaining.toLocaleString("en-IN")}
              </dd>
            </div>
          </dl>
          {low && (
            <p className="mt-2 text-[11px] font-medium text-destructive">
              Insufficient AI credits. Please upgrade your plan or purchase additional credits.
            </p>
          )}
          {canBilling && (
            <Link
              href="/dashboard/billing"
              onClick={() => setOpen(false)}
              className="mt-3 block rounded-lg bg-primary px-3 py-1.5 text-center text-xs font-semibold text-white hover:bg-primary/90"
            >
              Manage Credits
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
