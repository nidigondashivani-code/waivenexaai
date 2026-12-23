import { API_URL } from "@/config/runtime";
import "./pricing.css";
import { money, useCurrency } from "@/currency";
import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { useReducedMotion } from "framer-motion";
import * as m from "framer-motion/m";
import { ArrowRight, Check, ChevronDown, Coins, Globe, Sparkles, X } from "lucide-react";
import { Button, Skeleton, cn } from "@wavenexa/ui";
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

  // A direct hash visit can precede the lazy-loaded section and router scroll restoration.
  React.useEffect(() => {
    if (window.location.hash !== "#pricing") return;
    const frame = requestAnimationFrame(() => document.getElementById("pricing")?.scrollIntoView());
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <Section id="pricing" className="scroll-mt-2 pt-10! md:pt-12!" containerClassName="max-w-[1500px]! px-4! sm:px-6!">
      <SectionHeading
        id="pricing"
        kicker="Pricing"
        title="Simple plans that"
        highlight="scale with you."
        lead="Start with a 2-day free trial — no card required. Upgrade, downgrade or cancel any time."
      />
      <PricingControls value={billing} onChange={setBilling} />
      {isLoading ? (
        <div className="pricing-grid" aria-busy="true" aria-label="Loading plans">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="min-h-[43rem] rounded-3xl" />
          ))}
        </div>
      ) : isError || !plans?.length ? (
        <div className="mt-12 flex flex-col items-center gap-3 rounded-2xl border border-border bg-white/60 p-8 text-center">
          <p className="text-sm text-muted-foreground">Unable to load subscription plans right now.</p>
          <Button variant="outline" size="sm" onClick={() => refetch()}>Retry</Button>
        </div>
      ) : (
        <div className="pricing-grid">
          {plans.map((plan, index) => (
            <PricingCard key={plan.key} plan={plan} index={index}
              billing={plan.isTrial || plan.customPricing ? "monthly" : billing} />
          ))}
        </div>
      )}
    </Section>
  );
}

const periods = ["monthly", "annual"] as const;

function PricingControls({ value, onChange }: { value: Billing; onChange: (b: Billing) => void }) {
  const { code, settings, select } = useCurrency();
  return (
    <div className="mt-8 grid justify-items-center items-center gap-4 md:grid-cols-[1fr_auto_1fr]">
      <div role="radiogroup" aria-label="Billing period"
        className="relative isolate grid w-full max-w-[20rem] grid-cols-[2fr_3fr] rounded-full border border-primary/15 bg-white p-1 shadow-sm md:col-start-2 md:w-80">
        {periods.map((period) => (
          <label key={period} className="relative flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring has-[:focus-visible]:ring-offset-2">
            <input className="peer sr-only" type="radio" name="pricing-period" value={period}
              checked={value === period} onChange={() => onChange(period)} />
            <span className="capitalize text-muted-foreground transition-colors peer-checked:text-white">{period}</span>
            {period === "annual" && (
              <span className="rounded-full bg-success/10 px-1.5 py-0.5 text-[10px] font-bold text-success-700 peer-checked:bg-white/15 peer-checked:text-white">
                2 months free
              </span>
            )}
          </label>
        ))}
        <div aria-hidden className="pointer-events-none absolute inset-1 -z-10">
          <div className={cn("h-full rounded-full bg-primary shadow-sm motion-safe:transition-[transform,scale,translate] motion-safe:duration-300",
            "w-3/5 origin-left", value === "monthly" ? "scale-x-[0.666667]" : "translate-x-2/3")} />
        </div>
      </div>
      <label className="relative inline-flex items-center rounded-full border border-primary/15 bg-white shadow-xs md:justify-self-end">
        <Globe className="pointer-events-none absolute left-4 size-4 text-primary" aria-hidden />
        <select aria-label="Pricing currency" value={code} onChange={(event) => select(event.target.value)}
          className="min-h-11 cursor-pointer appearance-none rounded-full bg-transparent pr-10 pl-10 text-sm font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring">
          {settings.enabled.map((currency) => <option key={currency}>{currency}</option>)}
        </select>
        <ChevronDown className="pointer-events-none absolute right-4 size-4" aria-hidden />
      </label>
    </div>
  );
}

interface PricingCardProps {
  plan: PublicPlan;
  billing: Billing;
  index: number;
}

const PricingCard = React.memo(function PricingCard({ plan, billing, index }: PricingCardProps) {
  const reduced = useReducedMotion();
  const featured = plan.recommended;
  const { code, price } = useCurrency();
  const annual = billing === "annual";
  const amount = (annual ? plan.yearlyPrice : plan.price) / 100;
  const formatted = price("marketing-" + plan.key, annual ? "yearly" : "monthly",
    amount, plan.currency, annual ? 12 : 1).replace(/\.00$/, "");
  const charge = money(amount, plan.currency).replace(/\.00$/, "");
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
    <m.article
      aria-labelledby={`plan-${plan.key}`}
      initial={reduced ? false : { opacity: 0, y: 12 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: "some" }}
      transition={{ duration: reduced ? 0 : 0.38, delay: reduced ? 0 : index * 0.08, ease: "easeOut" }}
      className={cn(
        "relative grid min-w-0 grid-rows-subgrid gap-y-0 rounded-3xl border p-6 [overflow-wrap:anywhere]",
        "motion-safe:transition-[translate,border-color,box-shadow] motion-safe:duration-300 motion-safe:lg:hover:-translate-y-1",
        featured
          ? "border-blue-400/60 bg-linear-to-b from-[#10275c] to-[#1d4596] text-white shadow-[0_12px_32px_-10px_#10275c66] hover:border-blue-300 hover:shadow-xl"
          : "border-primary/12 bg-white text-foreground shadow-[0_6px_24px_-10px_#10275c20] hover:border-primary/30 hover:shadow-lg",
      )}
    >
      {featured && (
        <span className="absolute top-0 left-1/2 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/30 bg-linear-to-r from-[#174cae] to-[#0066ff] px-3 py-1 text-xs font-bold text-white shadow-sm">
          <Sparkles aria-hidden className="size-3.5" /> Most Popular
        </span>
      )}
      <h3 id={`plan-${plan.key}`} className="text-xl font-extrabold tracking-tight">{plan.name}</h3>
      <p className={cn("mt-1.5 text-sm leading-5", featured ? "text-white/85" : "text-slate-600")}>
        {plan.description}
      </p>
      <div className="mt-5 min-w-0" style={{ containerType: "inline-size" }}>
        <m.span
          key={formatted}
          initial={reduced ? false : { opacity: 0.4 }}
          animate={{ opacity: 1 }}
          transition={{ duration: reduced ? 0 : 0.3 }}
          className="block min-h-11 whitespace-nowrap text-[2.25rem] leading-[2.75rem] font-extrabold tracking-tight tabular-nums"
          style={plan.customPricing ? undefined : {
            fontSize: `clamp(1rem, calc((100cqi - ${plan.isTrial ? "0rem" : "3.5rem"}) * ${1.5 / Math.max(1, formatted.length)}), 2.25rem)`,
          }}
        >
          {plan.customPricing ? "Custom" : formatted}
          {!plan.customPricing && !plan.isTrial && (
            <span className={cn("ml-1 text-xs font-medium tracking-normal", featured ? "text-white/85" : "text-slate-600")}>/month</span>
          )}
        </m.span>
        <span className={cn("block text-xs leading-5 font-medium empty:hidden", featured ? "text-white/85" : "text-slate-600")}>
          {plan.customPricing ? "Contact sales for pricing" : plan.isTrial ? plan.duration : (
            annual ? `${charge} billed annually` : code !== plan.currency || formatted !== charge ? `${charge} at checkout` : ""
          )}
        </span>
      </div>
      <div className={cn("mt-4 flex items-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold",
        featured ? "bg-white/15" : "bg-primary-soft text-primary")}>
        <Coins aria-hidden className="size-4 shrink-0" />
        <span>{plan.credits.toLocaleString("en-IN")}{plan.customPricing ? "+" : ""} AI Credits{plan.isTrial ? "" : "/month"}</span>
      </div>
      <Button asChild loading={subscribing} fullWidth size="lg" rightIcon={<ArrowRight />}
        className={cn("mt-4 px-3 transition-[background-color,color,border-color,box-shadow,translate] duration-300",
          featured && "bg-white text-[#10275c] shadow-sm hover:bg-blue-50 hover:shadow-md hover:brightness-100")}
        variant={featured ? "primary" : "outline"}>
        <a href={href} onClick={handleSubscribe}>{cta}</a>
      </Button>
      <ul className={cn("mt-5 flex flex-col gap-2.5 border-t pt-5 text-sm leading-5", featured ? "border-white/20" : "border-primary/10")}>
        {plan.features.map((feature) => (
          <li key={feature} className="flex items-start gap-2">
            <Check aria-hidden className={cn("mt-0.5 size-4 shrink-0", featured ? "text-sky-200" : "text-brand-600")} />
            <span><span className="sr-only">Included: </span>{feature}</span>
          </li>
        ))}
        {plan.limitations.map((feature) => (
          <li key={feature} className={cn("flex items-start gap-2", featured ? "text-blue-100/85" : "text-slate-500")}>
            <X aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span><span className="sr-only">Unavailable: </span>{feature}</span>
          </li>
        ))}
      </ul>
    </m.article>
  );
});
