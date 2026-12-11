"use client";

import { AnimatePresence, motion } from "framer-motion";
import { FileText, Search, ShieldCheck, Sparkles } from "lucide-react";
import { cn } from "@wavenexa/ui-components";
import { VisualFrame } from "@/components/marketing/feature-split";
import { useSequence } from "./use-sequence";

const sources = [
  { title: "Refund Policy v3.pdf", where: "Help centre · p.4", score: 0.94 },
  { title: "Enterprise SLA.docx", where: "SharePoint · §2.1", score: 0.87 },
  { title: "Billing FAQ", where: "Notion", score: 0.71 },
];

/** Steps: 1 query, 2–4 sources retrieved, 5 answer streamed with citations. */
export function RagVisual() {
  const { ref, step } = useSequence<HTMLDivElement>(5, { interval: 850, hold: 3600 });

  return (
    <VisualFrame title="knowledge.wavenexa.ai / playground">
      <div ref={ref} className="flex flex-col gap-4 p-5 sm:p-6">
        <div className="flex items-center gap-2.5 rounded-xl border border-primary/15 bg-white px-3.5 py-3 shadow-xs">
          <Search className="size-4 text-primary" />
          <span className="text-sm text-foreground">Can enterprise customers get a refund after 30 days?</span>
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <span>Retrieved context</span>
            <span className="font-mono normal-case tracking-normal">hybrid · re-ranked</span>
          </div>
          <ul className="flex flex-col gap-2">
            {sources.map((s, i) => {
              const shown = step >= i + 2;
              return (
                <motion.li
                  key={s.title}
                  animate={{ opacity: shown ? 1 : 0.35 }}
                  className="flex items-center gap-3 rounded-xl border border-primary/10 bg-white/80 px-3 py-2.5"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary-soft text-primary">
                    <FileText className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1.5 truncate text-xs font-semibold text-foreground">
                      <span className="grid size-4 place-items-center rounded bg-primary text-[9px] font-bold text-white">{i + 1}</span>
                      {s.title}
                    </span>
                    <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-muted">
                      <motion.span
                        className="block h-full rounded-full bg-brand-gradient"
                        initial={false}
                        animate={{ width: shown ? `${s.score * 100}%` : "0%" }}
                        transition={{ duration: 0.6, ease: "easeOut" }}
                      />
                    </span>
                  </span>
                  <span className="hidden text-right sm:block">
                    <span className="block font-mono text-xs font-semibold text-foreground">{shown ? s.score.toFixed(2) : "—"}</span>
                    <span className="block text-[10px] text-muted-foreground">{s.where}</span>
                  </span>
                </motion.li>
              );
            })}
          </ul>
        </div>

        <div className="min-h-[132px] rounded-2xl border border-primary/15 bg-gradient-to-br from-primary-soft/60 to-white p-4">
          <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-primary">
            <Sparkles className="size-3.5" /> Answer
          </div>
          <AnimatePresence mode="wait">
            {step >= 5 ? (
              <motion.p
                key="answer"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="text-[13px] leading-relaxed text-foreground"
              >
                Yes. Enterprise plans can request a pro-rated refund within 90 days <Cite n={1} /> when service credits under the
                SLA don't apply <Cite n={2} />. Refunds are issued to the original payment method within 5 business days <Cite n={3} />.
              </motion.p>
            ) : (
              <motion.div key="loading" exit={{ opacity: 0 }} className="flex flex-col gap-2 pt-1">
                {[92, 78, 55].map((w) => (
                  <span key={w} className="h-2.5 animate-pulse rounded-full bg-primary/10" style={{ width: `${w}%` }} />
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <ShieldCheck className="size-3.5 text-success" /> Grounded in 3 sources · permission-filtered for “Enterprise customers”
        </div>
      </div>
    </VisualFrame>
  );
}

function Cite({ n }: { n: number }) {
  return (
    <sup className={cn("mx-0.5 inline-grid size-4 place-items-center rounded bg-primary align-text-top text-[9px] font-bold text-white")}>{n}</sup>
  );
}
