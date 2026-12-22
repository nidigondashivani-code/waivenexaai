import * as React from "react";
import { Badge, Progress, Skeleton, Tabs, TabsList, TabsTrigger, cn } from "@wavenexa/ui";
import { Coins, Sparkles } from "lucide-react";
import { ErrorState, SectionCard, formatDate, formatNumber } from "@/shared";
import { useCreditBalance, useCreditTransactions, useCreditUsage } from "@/features/foundation/billing/services/api";

export function CreditDashboard() {
  const [range, setRange] = React.useState<"daily" | "weekly" | "monthly">("daily");
  const balance = useCreditBalance();
  const usage = useCreditUsage(range);
  const history = useCreditTransactions({ page: 1, pageSize: 8 });

  if (balance.isLoading) return <Skeleton className="h-56 rounded-2xl" />;
  if (balance.error || !balance.data) return <ErrorState error={balance.error} onRetry={() => balance.refetch()} />;

  const w = balance.data;
  const total = w.allocatedCredits + w.purchasedCredits;
  const pct = Math.min(100, Math.max(0, w.percentUsed));
  const tone = pct >= 90 ? "bg-destructive" : pct >= 75 ? "bg-warning" : "bg-primary";

  return (
    <div className="grid gap-6">
      <SectionCard
        title={
          <span className="flex items-center gap-2">
            <Coins className="size-4 text-primary" aria-hidden />
            AI Credit Wallet
          </span>
        }
        description={`Resets ${formatDate(w.periodEnd)} · ${w.planKey.toUpperCase()} plan`}
      >
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs font-medium text-muted-foreground">Total Credits</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatNumber(total)}</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs font-medium text-muted-foreground">Used Credits</p>
            <p className="mt-1 text-2xl font-bold tabular-nums">{formatNumber(w.usedCredits)}</p>
          </div>
          <div className="rounded-xl border border-border p-4">
            <p className="text-xs font-medium text-muted-foreground">Remaining Credits</p>
            <p className={cn("mt-1 text-2xl font-bold tabular-nums", w.remainingCredits === 0 && "text-destructive")}>
              {formatNumber(w.remainingCredits)}
            </p>
          </div>
        </div>
        <div className="mt-4 grid gap-1.5">
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Wallet usage</span>
            <span className="tabular-nums font-medium">{Math.round(pct)}%</span>
          </div>
          <Progress value={pct} indicatorClassName={tone} aria-label="Credit wallet usage" />
        </div>
      </SectionCard>

      <SectionCard
        title={
          <span className="flex items-center gap-2">
            <Sparkles className="size-4 text-primary" aria-hidden />
            Credit Usage Analytics
          </span>
        }
        description="Track AI credits consumed across voice calls, speech-to-text, agent chat, and knowledge search."
        action={
          <Tabs value={range} onValueChange={(v) => setRange(v as "daily" | "weekly" | "monthly")}>
            <TabsList aria-label="Usage range">
              <TabsTrigger value="daily">Daily</TabsTrigger>
              <TabsTrigger value="weekly">Weekly</TabsTrigger>
              <TabsTrigger value="monthly">Monthly</TabsTrigger>
            </TabsList>
          </Tabs>
        }
      >
        {usage.isLoading ? (
          <Skeleton className="h-32 rounded-xl" />
        ) : usage.error || !usage.data ? (
          <ErrorState error={usage.error} onRetry={() => usage.refetch()} />
        ) : (
          <div className="grid gap-4">
            <div className="flex items-baseline justify-between">
              <span className="text-sm text-muted-foreground">Credits used ({range})</span>
              <span className="text-xl font-bold tabular-nums">{formatNumber(usage.data.totalCredits)}</span>
            </div>
            {usage.data.byFeature.length > 0 ? (
              <div className="grid gap-2 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
                {usage.data.byFeature.map((f) => (
                  <div key={f.feature} className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border px-3.5 py-2.5 text-sm">
                    <span className="min-w-0 truncate text-muted-foreground">{f.label}</span>
                    <span className="shrink-0 font-semibold tabular-nums">{formatNumber(f.credits)}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">No AI credits consumed in this period yet.</p>
            )}
          </div>
        )}
      </SectionCard>

      {history.data && history.data.items.length > 0 && (
        <SectionCard title="Recent Credit Activity" description="Latest AI credit allocations and usage.">
          <div className="divide-y divide-border text-sm">
            {history.data.items.map((item) => (
              <div key={item.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-2.5">
                <div className="flex min-w-0 items-center gap-2">
                  <Badge variant={item.kind === "USAGE" ? "secondary" : "soft"} size="sm" className="shrink-0">
                    {item.kind}
                  </Badge>
                  <span className="min-w-0 truncate">{item.feature}</span>
                </div>
                <div className="flex shrink-0 items-center gap-3 tabular-nums sm:gap-4">
                  <span className={item.kind === "USAGE" ? "text-foreground" : "text-success font-medium"}>
                    {item.kind === "USAGE" ? `-${formatNumber(item.credits)}` : `+${formatNumber(item.credits)}`}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDate(item.createdAt)}</span>
                </div>
              </div>
            ))}
          </div>
        </SectionCard>
      )}
    </div>
  );
}
