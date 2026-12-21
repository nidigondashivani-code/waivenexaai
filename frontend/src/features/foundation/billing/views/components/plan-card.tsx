import { PriceNote, useCurrency } from "@/currency";
import * as React from "react";
import { z } from "zod";
import { Alert, Badge, Button, Skeleton } from "@wavenexa/ui";
import { ArrowUpRight, RotateCcw, Ticket, XCircle } from "lucide-react";
import { ErrorState, FormDialog, KeyValue, SectionCard, StatusBadge, formatDate, useCan, useConfirm } from "@/shared";
import { useBillingMutations, useBillingOverview } from "@/features/foundation/billing/services/api";
import { formatMoney } from "@/features/foundation/billing/models/types";

const PROVIDER_LABEL: Record<string, string> = { manual: "Invoice (manual billing)", stripe: "Stripe", razorpay: "Razorpay" };
const couponSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9_-]{3,40}$/, "Use 3–40 letters, digits, - or _"),
});

/** Current plan, renewal and cancellation. */
export function PlanCard({ onChangePlan }: { onChangePlan: () => void }) {
  const display = useCurrency();
  const { data, isLoading, error, refetch } = useBillingOverview();
  const canManage = useCan("billing:manage");
  const confirm = useConfirm();
  const { cancel, resume, applyCoupon } = useBillingMutations();
  const [couponOpen, setCouponOpen] = React.useState(false);

  if (isLoading) return <Skeleton className="h-56 rounded-2xl" />;
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  const s = data.subscription;
  const paid = s.planId !== "free";
  const trialDaysLeft =
    s.status === "TRIALING" && s.trialEndsAt
      ? Math.max(0, Math.ceil((new Date(s.trialEndsAt).getTime() - Date.now()) / 86_400_000))
      : null;

  return (
    <SectionCard
      title={
        <span className="flex flex-wrap items-center gap-2">
          {s.planName} plan
          <StatusBadge status={s.status} />
          {s.cancelAtPeriodEnd && <Badge variant="warning">Ends {formatDate(s.currentPeriodEnd)}</Badge>}
        </span>
      }
      description={
        paid ? (
          <span className="tabular-nums">
            {display.price(s.planId,s.billingCycle==="YEARLY"?"yearly":"monthly",s.price/100,s.currency)} per {s.billingCycle === "YEARLY" ? "year" : "month"} <PriceNote />
          </span>
        ) : (
          "Free forever, with limits. Upgrade for more members, storage and usage."
        )
      }
      action={
        canManage && (
          <Button size="sm" leftIcon={<ArrowUpRight />} onClick={onChangePlan}>
            {paid ? "Change plan" : "Upgrade"}
          </Button>
        )
      }
    >
      {s.status === "EXPIRED" && (
        <Alert variant="destructive" title="Your free trial has expired. Upgrade your plan.">
          Premium AI features are paused until you subscribe to a paid plan.
        </Alert>
      )}
      {s.status === "TRIALING" && trialDaysLeft !== null && (
        <Alert variant="info" title={`${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"} remaining in your free trial`}>
          Your 2-day free trial ends on {formatDate(s.trialEndsAt!)}. Upgrade any time to keep uninterrupted access.
        </Alert>
      )}
      {s.status === "PAST_DUE" && (
        <Alert variant="warning" title="Payment overdue">
          An invoice is past its due date. Pay it from the Invoices tab to keep your plan.
        </Alert>
      )}
      <KeyValue
        items={[
          { label: "Billing cycle", value: s.billingCycle === "YEARLY" ? "Yearly" : "Monthly" },
          { label: "Current period", value: `${formatDate(s.currentPeriodStart)} – ${formatDate(s.currentPeriodEnd)}` },
          ...(trialDaysLeft !== null ? [{ label: "Trial remaining", value: `${trialDaysLeft} day${trialDaysLeft === 1 ? "" : "s"}` }] : []),
          { label: s.cancelAtPeriodEnd ? "Ends on" : "Renews on", value: paid ? formatDate(s.currentPeriodEnd) : "—" },
          { label: "Seats", value: s.limits.seats === null ? "Unlimited" : `${s.limits.seats} included` },
          { label: "Coupon", value: s.couponCode ? <Badge variant="soft">{s.couponCode}</Badge> : "None" },
          { label: "Payments", value: PROVIDER_LABEL[data.provider.name] ?? data.provider.name },
        ]}
      />
      {!data.provider.configured && (
        <Alert variant="warning" title="Payment gateway not configured">
          Billing is set to {PROVIDER_LABEL[data.provider.name] ?? data.provider.name}, but its API keys are missing, so paid plan changes
          cannot be checked out. Ask your platform administrator to add them.
        </Alert>
      )}
      {canManage && paid && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          <Button variant="outline" size="sm" leftIcon={<Ticket />} onClick={() => setCouponOpen(true)}>
            Apply coupon
          </Button>
          {s.cancelAtPeriodEnd ? (
            <Button variant="outline" size="sm" leftIcon={<RotateCcw />} loading={resume.isPending} onClick={() => resume.mutate()}>
              Keep my subscription
            </Button>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              className="text-destructive"
              leftIcon={<XCircle />}
              onClick={() =>
                confirm({
                  title: `Cancel the ${s.planName} plan?`,
                  description: `You keep ${s.planName} until ${formatDate(s.currentPeriodEnd)}. After that the organization moves to the Free plan and its limits apply. You can undo this until then.`,
                  confirmLabel: "Cancel at period end",
                  destructive: true,
                  onConfirm: () => cancel.mutateAsync(),
                })
              }
            >
              Cancel subscription
            </Button>
          )}
        </div>
      )}
      <FormDialog
        open={couponOpen}
        onOpenChange={setCouponOpen}
        title="Apply a coupon"
        description="The discount applies to your upcoming renewals while the coupon stays valid. To use a coupon on a plan change, enter it when you change plan."
        submitLabel="Apply"
        size="sm"
        schema={couponSchema}
        defaultValues={{ code: "" }}
        fields={[{ name: "code", label: "Coupon code", type: "text", placeholder: "LAUNCH20", required: true, autoComplete: "off" }]}
        onSubmit={(v) => applyCoupon.mutateAsync(v.code)}
      />
    </SectionCard>
  );
}
