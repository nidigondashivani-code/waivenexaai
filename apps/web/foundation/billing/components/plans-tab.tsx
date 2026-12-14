"use client";

import * as React from "react";
import {
  Alert,
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from "@wavenexa/ui-components";
import { Check } from "lucide-react";
import { ApiError } from "@/lib/api/client";
import { ErrorState, formatDate, formatNumber, useCan } from "../../shared";
import { useBillingMutations, useBillingOverview, usePlanPreview, usePlans } from "../api";
import { formatMoney, type BillingCycle, type Plan, type PlanLimits } from "../types";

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
  const { data, isLoading, error, refetch } = usePlans();
  const canManage = useCan("billing:manage");
  const [cycle, setCycle] = React.useState<BillingCycle | null>(null);
  const [target, setTarget] = React.useState<Plan | null>(null);

  if (isLoading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-96 rounded-2xl" />
        ))}
      </div>
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  const activeCycle = cycle ?? data.currentCycle;
  const yearlySaving = (p: Plan) => (p.monthlyPrice > 0 ? Math.round((1 - p.yearlyPrice / (p.monthlyPrice * 12)) * 100) : 0);
  const maxSaving = Math.max(0, ...data.plans.map(yearlySaving));

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={activeCycle} onValueChange={(v) => setCycle(v as BillingCycle)}>
          <TabsList aria-label="Billing cycle">
            <TabsTrigger value="MONTHLY">Monthly</TabsTrigger>
            <TabsTrigger value="YEARLY">Yearly{maxSaving > 0 ? ` · save up to ${maxSaving}%` : ""}</TabsTrigger>
          </TabsList>
        </Tabs>
        <p className="text-sm text-muted-foreground">Prices in {data.currency}. Change the currency in Billing details.</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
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
                <span className="text-3xl font-extrabold">{price === 0 ? "Free" : formatMoney(price, data.currency)}</span>
                {price > 0 && <span className="text-sm text-muted-foreground"> / {activeCycle === "YEARLY" ? "year" : "month"}</span>}
              </p>
              {canManage && (
                <Button variant={p.recommended && !isCurrent ? "primary" : "outline"} disabled={isCurrent} onClick={() => setTarget(p)}>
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
              </ul>
            </Card>
          );
        })}
      </div>
      {target && <ChangePlanDialog plan={target} cycle={activeCycle} onClose={() => setTarget(null)} />}
    </div>
  );
}

/** Preview (proration, credit, coupon, blockers) and confirm a plan change. */
function ChangePlanDialog({ plan, cycle, onClose }: { plan: Plan; cycle: BillingCycle; onClose: () => void }) {
  const [couponDraft, setCouponDraft] = React.useState("");
  const [coupon, setCoupon] = React.useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const preview = usePlanPreview({ planId: plan.id, billingCycle: cycle, couponCode: coupon });
  const { changePlan } = useBillingMutations();
  const hosted = !!useBillingOverview().data?.provider.hostedCheckout;
  const q = preview.data;
  const couponError = coupon && preview.error instanceof ApiError && preview.error.code?.startsWith("COUPON_") ? preview.error.message : null;

  const confirm = async () => {
    setSubmitError(null);
    try {
      const res = await changePlan.mutateAsync({ planId: plan.id, billingCycle: cycle, couponCode: coupon });
      if (res.status === "checkout_required" && res.checkout) {
        window.location.assign(res.checkout.url);
        return;
      }
      onClose();
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : "The plan could not be changed. Please try again.");
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !changePlan.isPending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>
            Switch to {plan.name} ({cycle === "YEARLY" ? "yearly" : "monthly"})
          </DialogTitle>
          <DialogDescription>
            {hosted
              ? "Review the charge, then pay on the secure checkout page. The plan changes once the payment is confirmed."
              : "Review the charge before confirming. The plan changes immediately and an invoice is issued for anything due."}
          </DialogDescription>
        </DialogHeader>

        <FormField label="Coupon code" error={couponError ?? undefined} htmlFor="change-plan-coupon">
          <div className="flex gap-2">
            <Input
              id="change-plan-coupon"
              value={couponDraft}
              onChange={(e) => setCouponDraft(e.target.value.toUpperCase())}
              placeholder="Optional"
              autoComplete="off"
              aria-invalid={!!couponError || undefined}
            />
            {coupon ? (
              <Button
                variant="outline"
                onClick={() => {
                  setCoupon(undefined);
                  setCouponDraft("");
                }}
              >
                Remove
              </Button>
            ) : (
              <Button variant="outline" disabled={!/^[A-Z0-9_-]{3,40}$/.test(couponDraft.trim())} onClick={() => setCoupon(couponDraft.trim())}>
                Apply
              </Button>
            )}
          </div>
        </FormField>

        {preview.isLoading ? (
          <Skeleton className="h-40 rounded-xl" />
        ) : preview.error && !couponError ? (
          <ErrorState error={preview.error} onRetry={() => preview.refetch()} />
        ) : q ? (
          <div className="grid gap-3">
            <table className="w-full text-sm">
              <tbody className="divide-y divide-border">
                {q.lineItems.map((l, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-2">{l.description}</td>
                    <td className={cn("py-2 text-right tabular-nums", l.amount < 0 && "text-success")}>{formatMoney(l.amount, q.currency)}</td>
                  </tr>
                ))}
                {q.discount > 0 && (
                  <tr>
                    <td className="py-2 pr-2">Coupon {q.coupon?.code}</td>
                    <td className="py-2 text-right tabular-nums text-success">−{formatMoney(q.discount, q.currency)}</td>
                  </tr>
                )}
                <tr className="font-bold">
                  <td className="py-2 pr-2">Due now</td>
                  <td className="py-2 text-right tabular-nums">{formatMoney(q.total, q.currency)}</td>
                </tr>
              </tbody>
            </table>
            <p className="text-sm text-muted-foreground">{q.note}</p>
            <p className="text-xs text-muted-foreground">
              New billing period: {formatDate(q.periodStart)} – {formatDate(q.periodEnd)}
            </p>
            {q.blockers.length > 0 && (
              <Alert variant="destructive" title="This change can't be made yet">
                <ul className="list-disc pl-4">
                  {q.blockers.map((b) => (
                    <li key={b.code}>{b.message}</li>
                  ))}
                </ul>
              </Alert>
            )}
          </div>
        ) : null}

        {submitError && <Alert variant="destructive" title={submitError} />}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={changePlan.isPending}>
            Cancel
          </Button>
          <Button onClick={confirm} loading={changePlan.isPending} disabled={!q || q.blockers.length > 0 || !!couponError || preview.isFetching}>
            {q && q.total > 0 ? (hosted ? `Continue to payment (${formatMoney(q.total, q.currency)})` : "Confirm and issue invoice") : "Confirm change"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
