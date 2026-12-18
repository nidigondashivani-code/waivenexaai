import { branding } from "@/config/branding";
import * as m from "framer-motion/m";
import { BookOpen, Bot, CreditCard, PhoneIncoming, Sparkles, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@wavenexa/ui";
import { VisualFrame } from "@/app/marketing/views/components/feature-split";
import { useSequence } from "./use-sequence";

type FlowNode = { id: string; label: string; sub: string; icon: LucideIcon; x: number; y: number };

// Positions in % of the canvas.
const flow: FlowNode[] = [
  { id: "trigger", label: "Inbound call", sub: "Trigger", icon: PhoneIncoming, x: 50, y: 12 },
  { id: "intent", label: "Detect intent", sub: "Billing · 94%", icon: Sparkles, x: 50, y: 37 },
  { id: "kb", label: "Search knowledge", sub: "Policies", icon: BookOpen, x: 28, y: 63 },
  { id: "tool", label: "Issue refund", sub: "Stripe tool", icon: CreditCard, x: 72, y: 63 },
  { id: "handoff", label: "Resolve or hand off", sub: "Human if > $500", icon: UserRound, x: 50, y: 88 },
];
const edges: [string, string][] = [
  ["trigger", "intent"],
  ["intent", "kb"],
  ["intent", "tool"],
  ["kb", "handoff"],
  ["tool", "handoff"],
];
const order = ["trigger", "intent", "kb", "tool", "handoff"];
const byId = Object.fromEntries(flow.map((n) => [n.id, n]));

export function AgentBuilderVisual() {
  const { ref, step } = useSequence<HTMLDivElement>(order.length, { interval: 900 });
  const activeIndex = Math.min(step, order.length) - 1;

  return (
    <VisualFrame title="studio.gavox.ai / agents / billing-assistant">
      <div ref={ref} className="grid sm:grid-cols-[1fr_190px]">
        <div className="bg-dot-grid relative h-[360px] sm:h-[400px]">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full">
            {edges.map(([a, b]) => {
              const from = byId[a]!;
              const to = byId[b]!;
              const lit = order.indexOf(b) <= activeIndex;
              const mid = (from.y + to.y) / 2;
              return (
                <path
                  key={`${a}-${b}`}
                  d={`M ${from.x} ${from.y} C ${from.x} ${mid}, ${to.x} ${mid}, ${to.x} ${to.y}`}
                  fill="none"
                  vectorEffect="non-scaling-stroke"
                  stroke={lit ? "var(--primary)" : "color-mix(in oklab, var(--primary) 25%, transparent)"}
                  strokeWidth={lit ? 2 : 1.5}
                  strokeDasharray={lit ? undefined : "4 4"}
                  className="transition-[stroke] duration-500"
                />
              );
            })}
          </svg>
          {flow.map((n) => {
            const idx = order.indexOf(n.id);
            const done = idx < activeIndex;
            const active = idx === activeIndex;
            const Icon = n.icon;
            return (
              <m.div
                key={n.id}
                className="absolute -translate-x-1/2 -translate-y-1/2"
                style={{ left: `${n.x}%`, top: `${n.y}%` }}
                animate={{ scale: active ? 1.06 : 1 }}
                transition={{ type: "spring", stiffness: 300, damping: 20 }}
              >
                <div
                  className={cn(
                    "flex items-center gap-2 rounded-xl border bg-white px-2.5 py-2 shadow-sm transition-colors duration-300",
                    active ? "border-primary shadow-glow" : done ? "border-primary/40" : "border-primary/12",
                  )}
                >
                  <span
                    className={cn(
                      "grid size-7 place-items-center rounded-lg transition-colors duration-300",
                      active || done ? "bg-primary text-white" : "bg-primary-soft text-primary",
                    )}
                  >
                    <Icon className="size-3.5" />
                  </span>
                  <span className="flex flex-col whitespace-nowrap leading-tight">
                    <span className="text-[11px] font-semibold text-foreground sm:text-xs">{n.label}</span>
                    <span className="text-[10px] text-muted-foreground">{n.sub}</span>
                  </span>
                </div>
              </m.div>
            );
          })}
        </div>

        <aside className="hidden flex-col gap-3 border-l border-primary/10 bg-white/70 p-4 sm:flex">
          <div className="flex items-center gap-2">
            <span className="grid size-8 place-items-center rounded-lg bg-brand-gradient text-white">
              <Bot className="size-4" />
            </span>
            <span className="text-xs font-bold text-foreground">Billing Assistant</span>
          </div>
          {[
            ["Model", `${branding.name} Pro`],
            ["Voice", "Aria · warm"],
            ["Languages", "EN, HI, ES"],
            ["Guardrails", "PII redaction"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-lg border border-primary/10 bg-white px-2.5 py-2">
              <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{k}</div>
              <div className="text-xs font-semibold text-foreground">{v}</div>
            </div>
          ))}
          <div className="mt-auto rounded-lg bg-success/10 px-2.5 py-2 text-[11px] font-semibold text-success-700">
            ✓ 412/412 simulations passed
          </div>
        </aside>
      </div>
    </VisualFrame>
  );
}
