import * as React from "react";
import { Alert, Badge, Button, Card, Skeleton, cn } from "@wavenexa/ui";
import { ArrowUpRight, Check, CreditCard, LifeBuoy, Lock, Mail, ReceiptText } from "lucide-react";
import { appLinks } from "@/config/site";
import { routes } from "@/config/routes";
import { Link, dynamic, useRouter } from "@/shared/controllers/router";
import { ErrorState, KeyValue, PageShell, SectionCard, StatusBadge, formatDate, formatNumber, useCan } from "@/shared";
import { usePublicPlans, useSubscriptionStatus } from "@/features/foundation/billing/services/api";
import { formatMoney, lockHeading, type PublicPlan } from "@/features/foundation/billing/models/types";

// The checkout (preview, coupon, Razorpay / Stripe / invoice) is the one the Billing page uses.
const ChangePlanDialog = dynamic(() => import("@/features/foundation/billing/views/components/change-plan-dialog").then((m) => m.ChangePlanDialog), { loading: () => null });

const SUPPORT_EMAIL = "mailto:support@waivenexa.ai";
const REQUIRED_MESSAGE = "This feature requires an active subscription. Please upgrade your plan.";
const limit = (n: number | null | undefined, one: string, many: string) => (n == null ? `Unlimited ${many}` : `${formatNumber(n)} ${n === 1 ? one : many}`);

/**
 * Where a locked organization lands instead of the dashboard: why it is locked, what is left of the
 * plan, and the paid plans to move to. Only someone who can manage billing (the owner) can start a
 * checkout; everyone else is told to ask the owner. The lock itself is enforced by the API.
 */
export function SubscriptionRequiredPage() {
  const router = useRouter();
  const status = useSubscriptionStatus();
  const catalog = usePublicPlans();
  const canManage = useCan("billing:manage");
  const canRead = useCan("billing:read");
  const [target, setTarget] = React.useState<PublicPlan | null>(null);

  const current = status.data;
  const sub = current?.subscription;
  const unlocked = sub?.usable === true;
  // Paid, or opened by hand while the plan is fine: there is nothing to do here.
  React.useEffect(() => {
    if (unlocked) router.replace(routes.dashboard);
  }, [unlocked, router]);

  const plans = catalog.data?.plans ?? [];
  const trialPlan = plans.find((p) => p.isTrial);
  const onTrialPlan = !!sub && sub.planId === (trialPlan?.key ?? "free");
  const heading = sub ? lockHeading({ state: sub.state, isTrial: onTrialPlan, trialDays: trialPlan?.trialDays }) : "An active subscription is required.";
  const endedOn = sub ? (onTrialPlan ? sub.trialEndDate : (sub.currentPeriodEnd ?? sub.nextBillingDate ?? current?.credits.periodEnd ?? null)) : null;
  const offered = plans.filter((p) => !p.isTrial);

  if (status.isLoading || unlocked) return <Skeleton className="h-96 rounded-2xl" />;

  return (
    <PageShell
      title={heading}
      description={sub?.restriction?.message ?? REQUIRED_MESSAGE}
      icon={<Lock />}
      actions={
        <div className="flex flex-wrap gap-2">
          {canRead && (
            <>
              <Button asChild variant="outline" size="sm" leftIcon={<CreditCard />}>
                <Link href={routes.billing}>Billing</Link>
              </Button>
              <Button asChild variant="outline" size="sm" leftIcon={<ReceiptText />}>
                <Link href={`${routes.billing}?tab=invoices`}>Payment history</Link>
              </Button>
            </>
          )}
          <Button asChild variant="ghost" size="sm" leftIcon={<LifeBuoy />}>
            <a href={SUPPORT_EMAIL}>Support</a>
          </Button>
        </div>
      }
    >
      {!canManage && (
        <Alert variant="info" title="Ask your organization owner to upgrade">
          Only the organization owner can choose a plan and pay for it. Your data, users, AI agents and knowledge base are kept and
          come back as soon as a plan is active.
        </Alert>
      )}
      {canManage && current && !current.gateway.configured && (
        <Alert variant="warning" title="Payment gateway not configured">
          Online payments are not set up yet, so a paid plan cannot be checked out here. Contact support to activate your plan.
        </Alert>
      )}

      {current && sub && (
        <SectionCard
          title={
            <span className="flex flex-wrap items-center gap-2">
              {sub.planName}
              <StatusBadge status={sub.state} />
            </span>
          }
          description="Nothing has been deleted. Upgrade to pick up where you left off."
        >
          <KeyValue
            items={[
              { label: "Current plan", value: sub.planName },
              {
                label: onTrialPlan ? "Trial expired on" : sub.state === "PAUSED" ? "Paused since" : "Period ended on",
                value: endedOn ? formatDate(endedOn) : "—",
              },
              {
                label: "Remaining credits",
                value: (
                  <span className="tabular-nums">
                    {formatNumber(current.credits.remaining)} <span className="font-normal text-muted-foreground">of {formatNumber(current.credits.allocated)} (locked until you upgrade)</span>
                  </span>
                ),
              },
            ]}
          />
        </SectionCard>
      )}

      <section aria-labelledby="upgrade-plans" className="grid gap-4">
        <h2 id="upgrade-plans" className="text-lg font-bold">
          Choose a plan to continue
        </h2>
        {catalog.isLoading ? (
          <div className="grid gap-4 @xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-4">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-80 rounded-2xl" />
            ))}
          </div>
        ) : catalog.error || !catalog.data ? (
          <ErrorState error={catalog.error} onRetry={() => catalog.refetch()} />
        ) : offered.length === 0 ? (
          <Alert variant="neutral" title="No plans are on offer right now. Contact support to activate your organization." />
        ) : (
          <div className="grid gap-4 @xl/workspace:grid-cols-2 @6xl/workspace:grid-cols-4">
            {offered.map((p) => (
              <Card key={p.key} className={cn("relative gap-4", p.recommended && "ring-2 ring-primary")}>
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-lg font-bold">{p.name}</h3>
                  {p.recommended && <Badge>Recommended</Badge>}
                </div>
                {p.description && <p className="min-h-10 text-sm text-muted-foreground">{p.description}</p>}
                <p className="tabular-nums">
                  <span className="text-2xl font-extrabold break-words">{p.customPricing ? "Custom" : formatMoney(p.price, p.currency)}</span>
                  {!p.customPricing && <span className="text-sm text-muted-foreground"> / month</span>}
                </p>
                {p.customPricing ? (
                  <Button asChild variant="outline" leftIcon={<Mail />}>
                    <a href={appLinks.sales}>Contact Sales</a>
                  </Button>
                ) : (
                  <Button
                    variant={p.recommended ? "primary" : "outline"}
                    leftIcon={<ArrowUpRight />}
                    disabled={!canManage}
                    title={canManage ? undefined : "Only the organization owner can upgrade the plan"}
                    onClick={() => setTarget(p)}
                  >
                    Upgrade to {p.name}
                  </Button>
                )}
                <dl className="grid gap-1.5 border-t border-border pt-4 text-sm">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">AI credits / month</dt>
                    <dd className="font-semibold tabular-nums">{formatNumber(p.monthlyCredits)}{p.customPricing ? "+" : ""}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">Team</dt>
                    <dd className="font-semibold">{limit(p.maxUsers, "user", "users")}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">AI agents</dt>
                    <dd className="font-semibold">{limit(p.maxAgents, "agent", "agents")}</dd>
                  </div>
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
            ))}
          </div>
        )}
      </section>

      {target && canManage && <ChangePlanDialog plan={{ id: target.key, name: target.name }} cycle="MONTHLY" onClose={() => setTarget(null)} />}
    </PageShell>
  );
}
