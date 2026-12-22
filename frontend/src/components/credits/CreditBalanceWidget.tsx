import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { Coins } from "lucide-react";
import { Link } from "@/shared/controllers/router";
import { Popover, PopoverContent, PopoverTrigger, cn } from "@wavenexa/ui";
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
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className={cn(
            "inline-flex size-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors max-md:@sm/bar:w-auto max-md:@sm/bar:px-2 @2xl/bar:w-auto @2xl/bar:px-2 @3xl/bar:px-2.5",
            low
              ? "border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/15"
              : "border-primary/20 bg-primary-soft/60 text-primary hover:bg-primary-soft",
          )}
          aria-label="AI Credits balance"
        >
          <Coins className="size-3.5 shrink-0" aria-hidden />
          <span className="hidden @3xl/bar:inline">Credits:</span>
          <span className="hidden max-w-24 truncate tabular-nums max-md:@sm/bar:inline @2xl/bar:inline">{remaining.toLocaleString("en-IN")}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(15rem,calc(100vw-1rem))] p-3.5 text-sm">
        <p className="font-bold text-foreground">AI Credits</p>
        <dl className="mt-2.5 space-y-1.5 text-xs">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Total</dt>
            <dd className="font-semibold tabular-nums">{total.toLocaleString("en-IN")}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">Used</dt>
            <dd className="font-semibold tabular-nums">{data.usedCredits.toLocaleString("en-IN")}</dd>
          </div>
          <div className="flex justify-between gap-3 border-t border-border pt-1.5">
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
            className="mt-3 block rounded-lg bg-primary px-3 py-2 text-center text-xs font-semibold text-white hover:bg-primary/90"
          >
            Manage Credits
          </Link>
        )}
      </PopoverContent>
    </Popover>
  );
}
