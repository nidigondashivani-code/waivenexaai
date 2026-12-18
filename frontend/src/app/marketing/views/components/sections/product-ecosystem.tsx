import { Link } from "@/shared/controllers/router";
import { ArrowUpRight } from "lucide-react";
import { cn, Stagger, StaggerItem } from "@wavenexa/ui";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";
import { SiteIcon } from "@/shared/views/icons";
import { products } from "@/config/site";

/** Bento grid: the first product gets a wide tile on large screens (2 + 1 + 1, then 1 + 1 + 1 + 1). */
const spans = ["lg:col-span-2"];

export function ProductEcosystem() {
  return (
    <Section id="products" className="bg-gradient-to-b from-white via-primary-soft/20 to-white">
      <SectionHeading
        id="products"
        kicker="Product ecosystem"
        title="Seven products."
        highlight="One connected system."
        lead="Start with the channel you need today. Everything you add later shares the same agents, knowledge, CRM and analytics. Pick a product to see how it works."
      />

      <Stagger inView className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        {products.map((p, i) => (
          <StaggerItem key={p.id} className={cn(spans[i])}>
            <Link
              href={p.href}
              className={cn(
                "group relative flex h-full min-h-52 flex-col justify-between overflow-hidden rounded-2xl border border-primary/10 bg-white p-6",
                "transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl",
                "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 motion-reduce:hover:translate-y-0",
              )}
            >
              <span
                aria-hidden
                className="absolute -right-16 -top-16 size-48 rounded-full bg-primary/10 blur-2xl transition-opacity duration-500 group-hover:opacity-100 sm:opacity-0"
              />
              <span
                aria-hidden
                className="pointer-events-none absolute -bottom-8 -right-6 text-primary/[0.06] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110 motion-reduce:transform-none"
              >
                <SiteIcon name={p.icon} className="size-40" />
              </span>
              <span className="relative flex items-start justify-between">
                <span className="grid size-12 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
                  <SiteIcon name={p.icon} className="size-5" />
                </span>
                <ArrowUpRight
                  aria-hidden
                  className="size-5 text-muted-foreground transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary"
                />
              </span>
              <span className="relative mt-8 block">
                <span className="block text-xl font-bold tracking-tight text-foreground">{p.name}</span>
                <span className="mt-1.5 block text-sm leading-relaxed text-muted-foreground">{p.tagline}</span>
                <span className="mt-4 flex flex-wrap gap-1.5">
                  {p.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-full border border-primary/12 bg-primary-soft/50 px-2.5 py-0.5 text-[11px] font-medium text-primary-soft-foreground transition-colors group-hover:border-primary/25"
                    >
                      {t}
                    </span>
                  ))}
                </span>
              </span>
            </Link>
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
