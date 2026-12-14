"use client";

import * as React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { Plus } from "lucide-react";
import { cn } from "@wavenexa/ui-components";
import { Section, SectionHeading } from "@/components/marketing/section";
import { appLinks } from "@/lib/site";

/** Product-specific FAQ accordion, styled like the home page FAQ. */
export function FeatureFaq({ name, items }: { name: string; items: readonly { q: string; a: string }[] }) {
  const [open, setOpen] = React.useState<number | null>(0);
  const baseId = React.useId();

  return (
    <Section id="faq">
      <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
        <SectionHeading
          id="faq"
          align="left"
          kicker="FAQ"
          title={`${name},`}
          highlight="answered."
          lead={
            <>
              Have a question about your own setup?{" "}
              <a
                href={appLinks.sales}
                className="rounded-sm font-semibold text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40"
              >
                Talk to our team
              </a>
              .
            </>
          }
        />

        <ul className="flex flex-col gap-3">
          {items.map((item, i) => {
            const isOpen = open === i;
            const btnId = `${baseId}-q${i}`;
            const panelId = `${baseId}-a${i}`;
            return (
              <li
                key={item.q}
                className={cn(
                  "rounded-2xl border bg-white transition-[border-color,box-shadow] duration-300",
                  isOpen ? "border-primary/30 shadow-lg" : "border-primary/10 hover:border-primary/20",
                )}
              >
                <h3>
                  <button
                    id={btnId}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpen(isOpen ? null : i)}
                    className="flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left text-base font-semibold text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 sm:px-6 sm:py-5"
                  >
                    {item.q}
                    <span
                      aria-hidden
                      className={cn(
                        "grid size-7 shrink-0 place-items-center rounded-full transition-[transform,background-color,color] duration-300",
                        isOpen ? "rotate-45 bg-primary text-white" : "bg-primary-soft text-primary",
                      )}
                    >
                      <Plus className="size-4" />
                    </span>
                  </button>
                </h3>
                <AnimatePresence initial={false}>
                  {isOpen && (
                    <m.div
                      id={panelId}
                      role="region"
                      aria-labelledby={btnId}
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: "auto", opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                      className="overflow-hidden"
                    >
                      <p className="px-5 pb-5 text-sm leading-relaxed text-muted-foreground sm:px-6 sm:text-[15px]">{item.a}</p>
                    </m.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      </div>
    </Section>
  );
}
