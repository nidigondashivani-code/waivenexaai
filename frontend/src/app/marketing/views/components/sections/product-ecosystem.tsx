import { useRef } from "react";
import { useReducedMotion, useScroll } from "framer-motion";
import * as m from "framer-motion/m";
import { cn } from "@wavenexa/ui";
import { Link } from "@/shared/controllers/router";
import { Section, SectionHeading } from "@/app/marketing/views/components/section";
import { SiteIcon } from "@/shared/views/icons";
import { products } from "@/config/site";

// Each segment spans one row including its spacing, so wrapped tags never break the rail.
function RailSegment() {
  const segment = useRef<HTMLSpanElement>(null);
  const { scrollYProgress } = useScroll({ target: segment, offset: ["start 82%", "end 82%"] });
  return (
    <span ref={segment} className="absolute top-0 left-0 h-full w-0.5 bg-blue-100">
      <m.span className="block h-full origin-top bg-gradient-to-b from-sky-500 via-blue-600 to-sky-500" style={{ scaleY: scrollYProgress }} />
    </span>
  );
}

function ProductRow({ product, index }: { product: (typeof products)[number]; index: number }) {
  const reduce = useReducedMotion();
  const delay = reduce ? 0 : index * 0.045;
  const last = index === products.length - 1;
  return (
    <li className="group relative pl-6 pb-5 last:pb-0 sm:pl-14 sm:pb-6">
      <div aria-hidden className="pointer-events-none absolute top-9 left-0 h-full w-6 sm:top-[3.25rem] sm:w-14">
        {!last && (reduce ? <span className="absolute h-full w-0.5 bg-sky-500" /> : <RailSegment />)}
        <span className="absolute inset-x-0 h-0.5 bg-gradient-to-r from-sky-400 to-blue-200" />
        <span className="absolute top-px left-px grid size-3.5 -translate-1/2 place-items-center rounded-full border border-blue-200 bg-white sm:size-4">
          <m.span
            initial={reduce ? false : { opacity: 0, scale: 0.5 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true }}
            transition={{ duration: reduce ? 0 : 0.3, delay }}
            className="size-2 rounded-full bg-blue-600 shadow-[0_0_0_5px_rgb(56_189_248/0.12),0_0_14px_#7dd3fc] sm:size-2.5"
          />
          <span className="absolute inset-0 rounded-full bg-sky-500 opacity-0 shadow-[0_0_16px_#38bdf8] group-hover:opacity-100 group-focus-within:opacity-100 motion-safe:transition-opacity" />
        </span>
      </div>
      <m.div
        initial={reduce ? false : { opacity: 0, x: -30 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true, amount: 0.12 }}
        transition={{ duration: reduce ? 0 : 0.5, delay, ease: [0.22, 1, 0.36, 1] }}
        className="relative focus-within:!opacity-100"
      >
        <Link
          href={product.href}
          className={cn(
            "grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-3 rounded-2xl border border-primary/10 bg-gradient-to-br from-white via-white to-sky-50/80 p-4 sm:gap-x-5 sm:gap-y-1.5 sm:p-6 lg:px-8",
            "shadow-[0_6px_24px_-12px_rgb(11_42_111/0.16)] hover:border-sky-300 hover:shadow-[0_14px_36px_-12px_rgb(30_95_185/0.22)]",
            "motion-safe:transition-[translate,box-shadow,border-color] motion-safe:duration-300 motion-safe:hover:-translate-y-1",
            "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
          )}
        >
          <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow sm:row-span-3 sm:size-14 sm:self-start sm:rounded-2xl">
            <SiteIcon name={product.icon} className="size-5 sm:size-6" />
          </span>
          <h3 className="text-base leading-tight font-bold tracking-tight text-primary sm:text-xl">{product.name}</h3>
          <p className="col-span-full text-sm leading-relaxed text-ink-600 sm:col-span-1 sm:col-start-2">{product.tagline}</p>
          <span className="col-span-full flex flex-wrap gap-1.5 sm:col-span-1 sm:col-start-2 sm:mt-2">
            {product.tags.map(tag => (
              <span key={tag} className="rounded-full border border-primary/10 bg-primary-soft/60 px-2.5 py-1 text-xs font-medium text-primary-soft-foreground">
                {tag}
              </span>
            ))}
          </span>
        </Link>
      </m.div>
    </li>
  );
}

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

      <ol className="mx-auto mt-10 max-w-5xl pl-3 sm:mt-14 sm:pl-4">
        {products.map((product, index) => (
          <ProductRow key={product.id} product={product} index={index} />
        ))}
      </ol>
    </Section>
  );
}
