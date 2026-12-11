"use client";

import { motion } from "framer-motion";
import { CalendarCheck, Check, Database, MessageCircle, UserCheck, Zap } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@wavenexa/ui-components";
import { VisualFrame } from "@/components/marketing/feature-split";
import { useSequence } from "./use-sequence";

const steps: { icon: LucideIcon; title: string; detail: string; app: string }[] = [
  { icon: Zap, title: "Intent detected: reschedule visit", detail: "Voice call · confidence 0.96", app: "Trigger" },
  { icon: CalendarCheck, title: "Find next available slot", detail: "Thu 14 Mar, 10:30 with Dr. Rao", app: "Google Calendar" },
  { icon: Database, title: "Update appointment record", detail: "Opportunity → Rescheduled", app: "Salesforce" },
  { icon: UserCheck, title: "Approval: fee waiver", detail: "Approved by Ops lead in 42s", app: "Slack" },
  { icon: MessageCircle, title: "Send confirmation", detail: "Template: visit_rescheduled", app: "WhatsApp" },
];

export function WorkflowVisual() {
  const { ref, step } = useSequence<HTMLDivElement>(steps.length, { interval: 1000, hold: 3000 });

  return (
    <VisualFrame title="workflows / reschedule-appointment · v12">
      <div ref={ref} className="p-5 sm:p-6">
        <ol className="relative flex flex-col gap-3">
          <span aria-hidden className="absolute bottom-6 left-[19px] top-6 w-px bg-primary/15" />
          <motion.span
            aria-hidden
            className="absolute left-[19px] top-6 w-px origin-top bg-primary"
            initial={false}
            animate={{ height: `${(Math.max(step - 1, 0) / (steps.length - 1)) * 86}%` }}
            transition={{ duration: 0.5, ease: "easeOut" }}
          />
          {steps.map((s, i) => {
            const done = i < step;
            const running = i === step;
            const Icon = s.icon;
            return (
              <li key={s.title} className="relative flex items-center gap-4">
                <span
                  className={cn(
                    "relative z-10 grid size-10 shrink-0 place-items-center rounded-xl border transition-colors duration-300",
                    done ? "border-primary bg-primary text-white" : running ? "border-primary bg-white text-primary" : "border-primary/15 bg-white text-muted-foreground",
                  )}
                >
                  {done ? <Check className="size-4" /> : <Icon className="size-4" />}
                  {running && <span className="absolute inset-0 animate-ping rounded-xl border border-primary/50" />}
                </span>
                <div
                  className={cn(
                    "flex flex-1 items-center justify-between gap-3 rounded-xl border bg-white/85 px-3.5 py-2.5 transition-[border-color,box-shadow] duration-300",
                    running ? "border-primary/40 shadow-glow" : "border-primary/10",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[13px] font-semibold text-foreground">{s.title}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">{s.detail}</span>
                  </span>
                  <span className="hidden shrink-0 rounded-md bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground sm:inline">{s.app}</span>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-5 flex items-center justify-between rounded-xl bg-primary-soft/60 px-4 py-3 text-xs">
          <span className="font-semibold text-primary-soft-foreground">Run #18,204</span>
          <span className="font-mono text-muted-foreground">{step >= steps.length ? "completed in 3.8s" : "running…"}</span>
        </div>
      </div>
    </VisualFrame>
  );
}
