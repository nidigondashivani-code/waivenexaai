import { useCurrency } from "@/currency";
import * as React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { ArrowRight, Check, Sparkles } from "lucide-react";
import { Button, cn, Stagger, StaggerItem } from "@wavenexa/ui";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";
import { pricingTiers, type PricingTier } from "@/config/site";

type Billing = "monthly" | "annual";

export function Pricing() {
  const [billing, setBilling] = React.useState<Billing>("annual");

  return (
    <Section id="pricing">
      <SectionHeading
        id="pricing"
        kicker="Pricing"
        title="Simple plans that"
        highlight="scale with you."
        lead="Explore GAVOX AI free for 48 hours. No credit card required."
      />

      <BillingToggle value={billing} onChange={setBilling} />

      <Stagger inView className="mt-12 grid grid-cols-1 items-stretch gap-6 sm:grid-cols-2 xl:grid-cols-4">
        {pricingTiers.map((tier) => (
          <StaggerItem key={tier.name} className="h-full">
            <PlanCard tier={tier} billing={billing} />
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}

function BillingToggle({ value, onChange }: { value: Billing; onChange: (b: Billing) => void }) {
  const {settings,code} = useCurrency();
  const regional = Object.keys(settings.prices).some(key=>key.startsWith(code+".marketing-"));
  const options: { id: Billing; label: string }[] = [
    { id: "monthly", label: "Monthly" },
    { id: "annual", label: "Annual" },
  ];
  return (
    <div className="mt-10 flex justify-center">
      <div role="radiogroup" aria-label="Billing period" className="relative inline-flex rounded-full border border-primary/12 bg-white p-1 shadow-xs">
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
                "relative z-10 flex items-center gap-2 rounded-full px-5 py-2 text-sm font-semibold transition-colors",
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
              {o.id === "annual" && !regional && <span className="rounded-full bg-primary/10 px-1.5 text-xs">&minus;20%</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PlanCard({ tier, billing }: { tier: PricingTier; billing: Billing }) {
  const {price:format} = useCurrency();
  const price = billing === "annual" ? tier.annual : tier.monthly;
  const featured = !!tier.featured;

  return (
    <div
      className={cn(
        "relative flex h-full flex-col rounded-3xl p-6 xl:px-5 transition-[transform,box-shadow] duration-300 hover:-translate-y-1 motion-reduce:hover:translate-y-0",
        featured
          ? "bg-gradient-to-b from-[#10275c] to-[#1d4596] text-white shadow-2xl ring-1 ring-primary/40"
          : "glass-card hover:shadow-xl",
      )}
    >
      {featured && (
        <span className="absolute -top-3 left-1/2 inline-flex -translate-x-1/2 items-center gap-1 rounded-full bg-brand-gradient px-3 py-1 text-xs font-bold text-white shadow-glow">
          <Sparkles aria-hidden className="size-3" /> Most popular
        </span>
      )}
      <h3 className={cn("text-lg font-bold", featured ? "text-white" : "text-foreground")}>{tier.name}</h3>
      <p className={cn("mt-1.5 text-sm md:min-h-10", featured ? "text-white/70" : "text-muted-foreground")}>{tier.description}</p>

      <div className="mt-6 flex flex-wrap min-h-[4.75rem] items-end gap-2">
        {price === null ? (
          <span className="text-4xl font-extrabold tracking-tight">Custom</span>
        ) : (
          <>
            <span className="relative min-w-0 overflow-hidden text-2xl [overflow-wrap:anywhere] font-extrabold tracking-tight">
              <AnimatePresence mode="popLayout" initial={false}>
                <m.span
                  key={price}
                  className="inline-block"
                  initial={{ y: 24, opacity: 0 }}
                  animate={{ y: 0, opacity: 1 }}
                  exit={{ y: -24, opacity: 0 }}
                  transition={{ duration: 0.25 }}
                >
                  {format("marketing-"+tier.name.toLowerCase(), billing==="annual"?"yearly":"monthly", price*(billing==="annual"?12:1),"USD",billing==="annual"?12:1)}
                </m.span>
              </AnimatePresence>
            </span>
            <span className={cn("pb-1.5 text-xs leading-tight", featured ? "text-white/70" : "text-muted-foreground")}>
              {tier.unit}
              {price > 0 && billing === "annual" && <span className="block">billed annually</span>}
            </span>
          </>
        )}
      </div>

      <Button
        asChild
        className={cn("mt-7 min-h-12 xl:min-h-16 h-auto whitespace-normal px-3 py-2 text-center", featured && "bg-white text-[#10275c] hover:bg-white/90 hover:brightness-100")}
        variant={featured ? "primary" : "outline"}
        size="lg"
        fullWidth
        rightIcon={<ArrowRight />}
      >
        <a href={tier.href}>{tier.cta}</a>
      </Button>

      <ul className={cn("mt-8 flex flex-col gap-3 border-t pt-6 text-sm", featured ? "border-white/15" : "border-primary/10")}>
        {tier.features.map((f) => (
          <li key={f} className="flex items-start gap-2.5">
            <span className={cn("mt-0.5 grid size-4.5 shrink-0 place-items-center rounded-full", featured ? "bg-white/15 text-sky-brand-200" : "bg-primary-soft text-primary")}>
              <Check aria-hidden className="size-3" />
            </span>
            <span className={featured ? "text-white/90" : "text-foreground"}>{f}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
