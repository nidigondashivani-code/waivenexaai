import { API_URL } from "@/config/runtime";
import { useCurrency } from "@/currency";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { ArrowRight, Check, Coins, Sparkles, X } from "lucide-react";
import { Button, Skeleton, cn, Stagger, StaggerItem } from "@wavenexa/ui";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";
import { appLinks } from "@/config/site";
import { hasSessionHintCookie } from "@/shared/controllers/router/guards";
import { request } from "@/services/api/client";

type Billing = "monthly" | "annual";

interface PublicPlan {
  id?: string;
  key: string;
  name: string;
  description: string | null;
  price: number;
  yearlyPrice: number;
  currency: string;
  duration: string;
  trialDays: number;
  isTrial: boolean;
  customPricing: boolean;
  credits: number;
  features: string[];
  limitations: string[];
  recommended: boolean;
}

async function fetchPublicPlans(): Promise<PublicPlan[]> {
  const res = await fetch(API_URL + "/plans");
  if (!res.ok) throw new Error("Could not load pricing plans.");
  const json = (await res.json()) as { data?: { plans?: PublicPlan[] }; plans?: PublicPlan[] };
  return json.data?.plans ?? json.plans ?? [];
}

export function Pricing() {
  const [billing, setBilling] = React.useState<Billing>("monthly");
  const { data: plans, isLoading, isError, refetch } = useQuery({
    queryKey: ["public-plans"],
    queryFn: fetchPublicPlans,
    staleTime: 60_000,
  });

  return (
    <Section id="pricing">
      <SectionHeading
        id="pricing"
        kicker="Pricing"
        title="Simple plans that"
        highlight="scale with you."
        lead="Start with a 2-day free trial — no card required. Upgrade, downgrade or cancel any time."
      />

      <BillingToggle value={billing} onChange={setBilling} />

      {isLoading ? (
        <div className="mt-12 grid gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 xl:gap-3.5">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-[28rem] rounded-3xl" />
          ))}
        </div>
      ) : isError || !plans ? (
        <div className="mt-12 flex flex-col items-center gap-3 rounded-2xl border border-border bg-white/60 p-8 text-center">
          <p className="text-sm text-muted-foreground">Unable to load subscription plans right now.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <Stagger inView className="mt-12 grid items-stretch gap-5 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 xl:gap-3.5">
          {plans.map((plan) => (
            <StaggerItem key={plan.key} className="h-full">
              <PlanCard plan={plan} billing={billing} />
            </StaggerItem>
          ))}
        </Stagger>
      )}
    </Section>
  );
}

function BillingToggle({ value, onChange }: { value: Billing; onChange: (b: Billing) => void }) {
  const options: { id: Billing; label: string }[] = [
    { id: "monthly", label: "Monthly" },
    { id: "annual", label: "Annual" },
  ];
  return (
    <div className="mt-10 flex justify-center">
      <div role="radiogroup" aria-label="Billing period" className="relative inline-flex max-w-full flex-wrap items-center justify-center rounded-full border border-primary/12 bg-white p-1 shadow-xs">
        {options.map((o) => {
          const selected = value === o.id;
          return (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(o.id)}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
                  e.preventDefault();
                  onChange(value === "monthly" ? "annual" : "monthly");
                }
              }}
              tabIndex={selected ? 0 : -1}
              className={cn(
                "relative z-10 flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-semibold transition-colors sm:gap-2 sm:px-5",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                selected ? "text-white" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {selected && (
                <m.span
                  layoutId="billing-pill"
                  aria-hidden
                  className="absolute inset-0 -z-10 rounded-full bg-primary shadow-glow"
                  transition={{ type: "spring", stiffness: 420, damping: 34 }}
                />
              )}
              {o.label}
              {o.id === "annual" && (
                <span className={cn("whitespace-nowrap rounded-full px-1.5 py-px text-[10px] font-bold", selected ? "bg-white/20 text-white" : "bg-success/12 text-success-700")}>
                  <span className="max-[374px]:hidden">2 months free</span><span className="min-[375px]:hidden">-2 mo</span>
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PlanCard({ plan, billing }: { plan: PublicPlan; billing: Billing }) {
  const featured = !!plan.recommended;
  const { price } = useCurrency();
  const annual = billing === "annual" && !plan.isTrial;
  const formatted = price("marketing-" + plan.key, annual ? "yearly" : "monthly",
    (annual ? plan.yearlyPrice : plan.price) / 100, plan.currency, annual ? 12 : 1);
  const cta = plan.isTrial ? "Start Free Trial" : plan.customPricing ? "Contact Sales" : "Subscribe Now";
  const href = plan.customPricing ? "mailto:sales@gavox.ai?subject=GAVOX%20AI%20Enterprise" : `${appLinks.signUp}?plan=${encodeURIComponent(plan.key)}`;
  const [subscribing, setSubscribing] = React.useState(false);

  const handleSubscribe = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    const signedIn = typeof document !== "undefined" && hasSessionHintCookie(document.cookie);
    if (plan.isTrial || plan.customPricing || !signedIn) return;
    e.preventDefault();
    setSubscribing(true);
    try {
      const res = await request<{ checkoutUrl?: string }>("/subscription/create-checkout", {
        method: "POST",
        body: { planId: plan.id ?? plan.key, billingCycle: billing === "annual" ? "YEARLY" : "MONTHLY" },
      });
      if (res.checkoutUrl) {
        window.location.href = res.checkoutUrl;
        return;
      }
      window.location.assign(href);
    } catch {
      window.location.assign(href);
    } finally {
      setSubscribing(false);
    }
  };

  return (
    <div
      className={cn(
        "relative flex h-full min-w-0 flex-col rounded-3xl p-6 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0 xl:p-4",
        featured
          ? "bg-gradient-to-b from-[#10275c] to-[#1d4596] text-white shadow-2xl ring-1 ring-primary/40"
          : "glass-card hover:shadow-xl",
      )}
    >
      {featured && (
        <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-brand-gradient px-3 py-1 text-xs font-bold text-white shadow-glow">
          <Sparkles aria-hidden className="size-3" /> Most Popular
        </span>
      )}
      <h3 className={cn("text-lg font-bold", featured ? "text-white" : "text-foreground")}>{plan.name}</h3>
      <p className={cn("mt-1.5 min-h-10 text-sm", featured ? "text-white/75" : "text-muted-foreground")}>{plan.description}</p>

      <div className="mt-5 flex flex-wrap min-h-[4.75rem] items-end gap-2">
        {plan.customPricing ? (
          <span className="text-3xl font-extrabold tracking-tight">Custom</span>
        ) : (
          <>
            <span className="relative min-w-0 overflow-hidden text-2xl [overflow-wrap:anywhere] font-extrabold tracking-tight">
              <AnimatePresence mode="popLayout" initial={false}>
                <m.span
                  key={billing}
                  className="inline-block"
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -24, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  {formatted}
                </m.span>
              </AnimatePresence>
            </span>
            <span className={cn("pb-1 text-xs leading-tight", featured ? "text-white/75" : "text-muted-foreground")}>
              {plan.isTrial ? plan.duration : "/ month"}
              {!plan.isTrial && billing === "annual" && <span className="block">billed annually</span>}
            </span>
          </>
        )}
      </div>

      <div
        className={cn(
          "mt-4 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold",
          featured ? "bg-white/15 text-white" : "bg-primary-soft text-primary",
        )}
      >
        <Coins aria-hidden className="size-3.5 shrink-0" />
        <span>
          {plan.credits.toLocaleString("en-IN")}
          {plan.customPricing ? "+" : ""} AI Credits{plan.isTrial ? "" : "/month"}
        </span>
      </div>

      <Button
        asChild
        loading={subscribing}
        className={cn("mt-5", featured && "bg-white text-[#10275c] hover:bg-white/90 hover:brightness-100")}
        variant={featured ? "primary" : "outline"}
        size="lg"
        fullWidth
        rightIcon={<ArrowRight />}
      >
        <a href={href} onClick={handleSubscribe}>
          {cta}
        </a>
      </Button>

      <ul className={cn("mt-6 flex flex-col gap-2.5 border-t pt-5 text-sm", featured ? "border-white/15" : "border-primary/10")}>
        {plan.features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", featured ? "bg-white/15 text-sky-brand-200" : "bg-primary-soft text-primary")}>
              <Check aria-hidden className="size-3" />
            </span>
            <span className={featured ? "text-white/90" : "text-foreground"}>{f}</span>
          </li>
        ))}
        {plan.limitations.map((l) => (
          <li key={l} className="flex items-start gap-2 opacity-65">
            <span className={cn("mt-0.5 grid size-4 shrink-0 place-items-center rounded-full", featured ? "bg-white/10 text-white/70" : "bg-muted text-muted-foreground")}>
              <X aria-hidden className="size-3" />
            </span>
            <span className={cn("line-through", featured ? "text-white/70" : "text-muted-foreground")}>{l}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
