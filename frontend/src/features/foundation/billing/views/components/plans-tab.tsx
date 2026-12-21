import { PriceNote, useCurrency } from "@/currency";
import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Badge, Button, Card, Skeleton, Tabs, TabsList, TabsTrigger, cn } from "@wavenexa/ui";
import { Check, X } from "lucide-react";
import { ErrorState, formatNumber, useCan } from "@/shared";
import { usePlans } from "@/features/foundation/billing/services/api";
import { type BillingCycle, type Plan, type PlanLimits } from "@/features/foundation/billing/models/types";

// Mounted only while a plan change is being confirmed: the dialog downloads on first use.
const ChangePlanDialog = dynamic(() => import("./change-plan-dialog").then((m) => m.ChangePlanDialog), { loading: () => null });

const LIMIT_ROWS: { key: keyof PlanLimits; label: string; fmt: (n: number) => string }[] = [
  { key: "seats", label: "Members", fmt: (n) => formatNumber(n) },
  { key: "storageGb", label: "Storage", fmt: (n) => (n >= 1000 ? `${n / 1000} TB` : `${n} GB`) },
  { key: "aiCredits", label: "AI credits / month", fmt: (n) => formatNumber(n) },
  { key: "voiceMinutes", label: "Voice minutes / month", fmt: (n) => formatNumber(n) },
  { key: "whatsappMessages", label: "WhatsApp messages / month", fmt: (n) => formatNumber(n) },
  { key: "apiCalls", label: "API calls / month", fmt: (n) => formatNumber(n) },
];

/** Plan comparison with monthly / yearly pricing; choosing a plan opens the change dialog. */
export function PlansTab() {
  const display = useCurrency();
  const { data, isLoading, error, refetch } = usePlans();
  const canManage = useCan("billing:manage");
  const [cycle, setCycle] = React.useState<BillingCycle | null>(null);
  const [target, setTarget] = React.useState<Plan | null>(null);

  if (isLoading) {
    return (
      <div className="grid gap-4 @xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-96 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  const activeCycle = cycle ?? data.currentCycle;
  const yearlySaving = (p: Plan) => (p.monthlyPrice > 0 ? Math.round((1 - p.yearlyPrice / (p.monthlyPrice * 12)) * 100) : 0);
  const maxSaving = Object.keys(display.settings.prices).length ? 0 : Math.max(0, ...data.plans.map(yearlySaving));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={activeCycle} onValueChange={(v) => setCycle(v as BillingCycle)}>
          <TabsList aria-label="Billing cycle">
            <TabsTrigger value="MONTHLY">Monthly</TabsTrigger>
            <TabsTrigger value="YEARLY">Yearly{maxSaving > 0 ? ` · save up to ${maxSaving}%` : ""}</TabsTrigger>
          </TabsList>
        </Tabs>
        <p className="text-sm text-muted-foreground"><PriceNote /></p>
      </div>
      <div className="grid gap-4 @xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-4">
        {data.plans.map((p) => {
          const price = activeCycle === "YEARLY" ? p.yearlyPrice : p.monthlyPrice;
          const isCurrent = p.current && activeCycle === data.currentCycle;
          return (
            <Card key={p.id} className={cn("relative gap-4", p.recommended && "ring-2 ring-primary")}>
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-lg font-bold">{p.name}</h3>
                {p.current ? <Badge variant="success">Current</Badge> : p.recommended ? <Badge>Recommended</Badge> : null}
              </div>
              <p className="min-h-10 text-sm text-muted-foreground">{p.description}</p>
              <p className="tabular-nums">
                <span className="text-2xl break-words font-extrabold">{p.custom ? "Custom" : price === 0 ? "Free" : display.price(p.id,activeCycle==="YEARLY"?"yearly":"monthly",price/100,data.currency)}</span>
                {!p.custom && price > 0 && <span className="text-sm text-muted-foreground"> / {activeCycle === "YEARLY" ? "year" : "month"}</span>}
              </p>
              {canManage && (
                <Button variant={p.recommended && !isCurrent ? "primary" : "outline"} disabled={isCurrent || p.selectable === false} onClick={() => setTarget(p)}>
                  {isCurrent ? "Your plan" : p.rank > (data.plans.find((x) => x.current)?.rank ?? 0) ? `Upgrade to ${p.name}` : p.current ? `Switch to ${activeCycle.toLowerCase()}` : `Switch to ${p.name}`}
                </Button>
              )}
              <dl className="grid gap-1.5 border-t border-border pt-4 text-sm">
                {LIMIT_ROWS.map((r) => (
                  <div key={r.key} className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">{r.label}</dt>
                    <dd className="font-semibold tabular-nums">{p.limits[r.key] === null ? "Unlimited" : r.fmt(p.limits[r.key] as number)}</dd>
                  </div>
                ))}
              </dl>
              <ul className="grid gap-1.5 text-sm">
                {p.features.map((f) => (
                  <li key={f} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                    {f}
                  </li>
                ))}
                {(p.limitations ?? []).map((l) => (
                  <li key={l} className="flex items-start gap-2 text-muted-foreground">
                    <X className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                    <span className="line-through">{l}</span>
                  </li>
                ))}
              </ul>
            </Card>
          );
        })}
      </div>
      {target && <ChangePlanDialog plan={target} cycle={activeCycle} onClose={() => setTarget(null)} />}
    </div>
  );
}
