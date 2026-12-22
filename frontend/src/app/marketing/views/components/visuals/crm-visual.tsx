import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { Bot, Check, MessageCircle, PhoneCall, Sparkles, Workflow } from "lucide-react";
import { cn } from "@wavenexa/ui";
import { VisualFrame } from "@/app/marketing/views/components/feature-split";
import { useSequence } from "./use-sequence";

const stages = ["Lead", "Qualified", "Demo", "Proposal", "Won"] as const;

/** Each event lands on the timeline and moves the deal one stage forward. */
const events = [
  { icon: MessageCircle, channel: "WhatsApp", tone: "success", text: "Asked about fleet pricing for 40 vehicles", time: "Mon 09:12" },
  { icon: PhoneCall, channel: "Voice AI", tone: "primary", text: "Qualified: budget approved, decision by Q3", time: "Mon 09:40" },
  { icon: Bot, channel: "AI agent", tone: "sky", text: "Booked demo with Priya R. for Wednesday", time: "Mon 09:41" },
  { icon: Workflow, channel: "Workflow", tone: "primary", text: "Proposal sent and countersigned", time: "Thu 16:05" },
] as const;

const tones = {
  success: "bg-success/12 text-success-700",
  primary: "bg-primary-soft text-primary",
  sky: "bg-sky-brand-50 text-sky-brand-700",
} as const;

/** Contact record: a unified timeline fills with channel events while the deal advances. */
export function CrmVisual() {
  const { ref, step } = useSequence<HTMLDivElement>(events.length, { interval: 1500, hold: 3200 });
  const stage = Math.min(step, stages.length - 1);
  const won = stage === stages.length - 1;

  return (
    <VisualFrame title="crm.gavox.ai / contacts / arjun-mehta">
      <div ref={ref} className="flex flex-col gap-5 p-5 sm:p-6">
        {/* contact */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-gradient-to-br from-sky-brand-300 to-primary text-sm font-bold text-white">AM</span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-bold text-foreground">Arjun Mehta</div>
              <div className="truncate text-xs text-muted-foreground">Head of Operations · Atlas Logistics</div>
            </div>
          </div>
          <div className="shrink-0 text-left leading-tight min-[375px]:text-right">
            <div className="text-[11px] text-muted-foreground">Deal value</div>
            <div className="text-sm font-extrabold tracking-tight text-foreground">$48,000</div>
          </div>
        </div>

        {/* pipeline */}
        <div className="rounded-2xl border border-primary/10 bg-gradient-to-b from-primary-soft/50 to-white p-3.5">
          <div className="mb-2.5 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <span>Fleet renewal · 2026</span>
            <m.span
              key={stages[stage]}
              initial={{ opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              className={cn(
                "rounded-full px-2 py-0.5 font-mono text-[10px] normal-case tracking-normal",
                won ? "bg-success/12 text-success-700" : "bg-white text-primary",
              )}
            >
              {stages[stage]}
            </m.span>
          </div>
          <ol className="grid grid-cols-5 gap-1.5">
            {stages.map((s, i) => {
              const done = i <= stage;
              return (
                <li key={s} className="flex min-w-0 flex-col gap-1.5">
                  <span className="relative h-1.5 overflow-hidden rounded-full bg-primary/10">
                    <m.span
                      className={cn("absolute inset-y-0 left-0 rounded-full", won ? "bg-success" : "bg-primary")}
                      initial={false}
                      animate={{ width: done ? "100%" : "0%" }}
                      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                    />
                  </span>
                  <span className={cn("truncate text-[9px] font-medium min-[375px]:text-[10px]", done ? "text-foreground" : "text-muted-foreground")} title={s}>{s}</span>
                </li>
              );
            })}
          </ol>
        </div>

        {/* unified timeline, newest first */}
        <div>
          <div className="mb-2 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
            <span>Timeline</span>
            <span className="font-mono normal-case tracking-normal">all channels</span>
          </div>
          <ol className="flex min-h-[236px] flex-col gap-2">
            <AnimatePresence initial={false}>
              {events
                .slice(0, step)
                .map((e, i) => ({ ...e, i }))
                .reverse()
                .map((e) => (
                  <m.li
                    key={e.i}
                    layout
                    initial={{ opacity: 0, x: -16 }}
                    animate={{ opacity: 1, x: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.35 }}
                    className="flex items-center gap-3 rounded-xl border border-primary/10 bg-white/80 px-3 py-2.5"
                  >
                    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", tones[e.tone])}>
                      <e.icon className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1 leading-tight">
                      <span className="block truncate text-[13px] font-medium text-foreground">{e.text}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {e.channel} · {e.time}
                      </span>
                    </span>
                    <Check className="size-3.5 shrink-0 text-success" />
                  </m.li>
                ))}
            </AnimatePresence>
          </ol>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 pt-4">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/12 bg-white px-2.5 py-1 text-[11px] font-medium text-foreground">
            <Sparkles className="size-3 text-primary" />
            Auto-logged by AI
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/12 bg-white px-2.5 py-1 text-[11px] font-medium text-foreground">
            Next: onboarding call
          </span>
        </div>
      </div>
    </VisualFrame>
  );
}
