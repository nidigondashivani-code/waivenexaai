import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { Alert, Tabs, TabsContent, TabsList, TabsTrigger } from "@wavenexa/ui";
import { CreditCard } from "lucide-react";
import { PageShell, useCan, lazySection } from "@/shared";
import { useTabParam } from "@/features/foundation/security/views/components/use-tab-param";
import { useBillingMutations } from "@/features/foundation/billing/services/api";
import { PlanCard } from "@/features/foundation/billing/views/components/plan-card";
import { UsageMeters } from "@/features/foundation/billing/views/components/usage-meters";

const PlansTab = lazySection(() => import("@/features/foundation/billing/views/components/plans-tab").then((m) => m.PlansTab));
const CreditDashboard = lazySection(() => import("@/features/foundation/billing/views/components/credit-dashboard").then((m) => m.CreditDashboard));
const InvoicesTab = lazySection(() => import("@/features/foundation/billing/views/components/invoices-tab").then((m) => m.InvoicesTab));
const PaymentMethodsTab = lazySection(() => import("@/features/foundation/billing/views/components/payment-methods-tab").then((m) => m.PaymentMethodsTab));
const BillingDetailsTab = lazySection(() => import("@/features/foundation/billing/views/components/billing-details-tab").then((m) => m.BillingDetailsTab));

const TABS = ["overview", "plans", "credits", "invoices", "payment-methods", "details"] as const;
const LABELS: Record<(typeof TABS)[number], string> = {
  overview: "Overview",
  plans: "Plans",
  credits: "Credits & Usage",
  invoices: "Invoices & payments",
  "payment-methods": "Payment methods",
  details: "Billing details",
};

type CheckoutState = { kind: "confirming" } | { kind: "done"; message: string } | { kind: "error"; message: string } | { kind: "canceled" };

/** Confirms a hosted checkout when the gateway sends the browser back (?checkout=success&session_id=…). */
function useCheckoutReturn(): CheckoutState | null {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const canManage = useCan("billing:manage");
  const { confirmCheckout } = useBillingMutations();
  const [state, setState] = React.useState<CheckoutState | null>(null);
  const started = React.useRef(false);

  React.useEffect(() => {
    const outcome = params.get("checkout");
    if (!outcome || started.current) return;
    started.current = true;
    const sessionId = params.get("session_id") ?? params.get("razorpay_payment_link_id");
    const clean = new URLSearchParams(params.toString());
    for (const k of [...clean.keys()]) if (k === "checkout" || k === "provider" || k === "session_id" || k.startsWith("razorpay_")) clean.delete(k);
    router.replace(clean.size ? `${pathname}?${clean}` : pathname, { scroll: false });

    if (outcome !== "success") return setState({ kind: "canceled" });
    if (!sessionId || !canManage) return setState({ kind: "error", message: "We couldn't confirm the payment from this link. If you were charged, your plan updates once billing confirms it." });
    setState({ kind: "confirming" });
    confirmCheckout
      .mutateAsync(sessionId)
      .then((r) => setState({ kind: "done", message: `Payment received. You're now on the ${r.subscription.planName} plan.` }))
      .catch((err: Error) => setState({ kind: "error", message: err.message }));
  }, [params, router, pathname, canManage, confirmCheckout]);

  return state;
}

/** Billing: plan and usage, plan comparison, invoices and payments, payment methods, billing details. */
export function BillingPage() {
  const [tab, setTab] = useTabParam(TABS, "overview", { usage: "overview", payments: "invoices", "payment-history": "invoices" });
  const checkout = useCheckoutReturn();

  return (
    <PageShell title="Billing" description="Your plan, usage, invoices and payment details." icon={<CreditCard />} permission="billing:read">
      {checkout?.kind === "confirming" && <Alert variant="info" title="Confirming your payment…" />}
      {checkout?.kind === "done" && <Alert variant="success" title={checkout.message} />}
      {checkout?.kind === "error" && <Alert variant="warning" title="Payment not confirmed">{checkout.message}</Alert>}
      {checkout?.kind === "canceled" && <Alert variant="neutral" title="Checkout canceled. Your plan has not changed." />}
      <Tabs value={tab} onValueChange={setTab} variant="underline">
        <TabsList aria-label="Billing sections" className="max-w-full overflow-x-auto">
          {TABS.map((t) => (
            <TabsTrigger key={t} value={t}>
              {LABELS[t]}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="overview" className="grid gap-6 pt-2">
          <PlanCard onChangePlan={() => setTab("plans")} />
          <UsageMeters />
        </TabsContent>
        <TabsContent value="plans" className="pt-2">
          <PlansTab />
        </TabsContent>
        <TabsContent value="credits" className="pt-2">
          <CreditDashboard />
        </TabsContent>
        <TabsContent value="invoices" className="pt-2">
          <InvoicesTab />
        </TabsContent>
        <TabsContent value="payment-methods" className="pt-2">
          <PaymentMethodsTab />
        </TabsContent>
        <TabsContent value="details" className="pt-2">
          <BillingDetailsTab />
        </TabsContent>
      </Tabs>
    </PageShell>
  );
}
