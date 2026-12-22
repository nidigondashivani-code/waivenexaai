import * as React from "react";
import { Alert, Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, FormField, Input, Skeleton, cn } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { ErrorState, formatDate } from "@/shared";
import { useBillingMutations, useBillingOverview, usePlanPreview } from "@/features/foundation/billing/services/api";
import { openRazorpaySubscriptionCheckout } from "@/features/foundation/billing/services/utils/razorpay-checkout";
import { formatMoney, type BillingCycle, type Plan } from "@/features/foundation/billing/models/types";

/** Preview (proration, credit, coupon, blockers) and confirm a plan change. */
export function ChangePlanDialog({ plan, cycle, onClose }: { plan: Pick<Plan, "id" | "name">; cycle: BillingCycle; onClose: () => void }) {
  const [couponDraft, setCouponDraft] = React.useState("");
  const [coupon, setCoupon] = React.useState<string | undefined>(undefined);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const preview = usePlanPreview({ planId: plan.id, billingCycle: cycle, couponCode: coupon });
  const { changePlan, createSubscription, createStripeCheckout, verifySubscription } = useBillingMutations();
  const providerName = useBillingOverview().data?.provider.name;
  const hosted = !!useBillingOverview().data?.provider.hostedCheckout;
  const q = preview.data;
  const couponError = coupon && preview.error instanceof ApiError && preview.error.code?.startsWith("COUPON_") ? preview.error.message : null;

  const confirm = async () => {
    setSubmitError(null);
    try {
      if (providerName === "stripe") {
        const res = await createStripeCheckout.mutateAsync({ planId: plan.id, billingCycle: cycle });
        if (res.checkoutUrl) {
          window.location.href = res.checkoutUrl;
          return;
        }
      }
      if (providerName === "razorpay") {
        const res = await createSubscription.mutateAsync({ planKey: plan.id, billingCycle: cycle });
        if (res.status === "checkout_required" && res.checkout) {
          await openRazorpaySubscriptionCheckout(res.checkout, async (payment) => {
            await verifySubscription.mutateAsync(payment);
            onClose();
          });
          return;
        }
        onClose();
        return;
      }
      const res = await changePlan.mutateAsync({ planId: plan.id, billingCycle: cycle, couponCode: coupon });
      if (res.status === "checkout_required" && res.checkout) {
        window.location.assign(res.checkout.url);
        return;
      }
      onClose();
    } catch (err) {
      setSubmitError(err instanceof ApiError ? err.message : (err as Error)?.message ?? "The plan could not be changed. Please try again.");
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
          <div className="flex flex-col gap-2 sm:flex-row">
            <Input
              id="change-plan-coupon"
              className="min-w-0 flex-1"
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
            <div className="overflow-x-auto overscroll-x-contain">
            <table className="w-full text-sm">
              <caption className="mb-2 text-left font-medium">Actual billing amounts in {q.currency}</caption>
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
            </div>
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
