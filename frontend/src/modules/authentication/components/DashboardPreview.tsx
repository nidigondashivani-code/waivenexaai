import { BarChart3, Bot, Check, Contact, LayoutDashboard, MessageCircle, Mic, Phone, Workflow, Zap, type LucideIcon } from "lucide-react";
import { cn } from "@wavenexa/ui";

const NAV = [LayoutDashboard, Bot, Mic, Workflow, BarChart3];
const AGENTS: { name: string; task: string; icon: LucideIcon }[] = [
  { name: "Sales agent", task: "Qualifying a lead", icon: Contact },
  { name: "Support agent", task: "Replying on WhatsApp", icon: MessageCircle },
  { name: "Voice agent", task: "On a call", icon: Mic },
];
const BARS = [38, 52, 46, 64, 58, 76, 70, 92];
const WAVE = [6, 12, 18, 10, 20, 14, 8, 16, 11, 6];
const STEPS: { label: string; icon: LucideIcon }[] = [
  { label: "New call", icon: Phone },
  { label: "AI handles it", icon: Zap },
  { label: "CRM updated", icon: Check },
];

const panel = "rounded-xl border border-ink-200/70 bg-white p-3";

/** Illustration of the product. Purely decorative, so it is hidden from assistive technology. */
export default function DashboardPreview() {
  return (
    <div aria-hidden className="relative select-none pb-5 pr-4 text-2xs animate-in fade-in-0 duration-500">
      <div className="auth-glass flex h-60 overflow-hidden rounded-2xl">
        <div className="flex w-11 shrink-0 flex-col items-center gap-2 border-r border-ink-200/60 py-3">
          {NAV.map((Icon, i) => (
            <span key={i} className={cn("grid size-7 place-items-center rounded-lg text-ink-500", i === 0 && "auth-gradient text-white")}>
              <Icon className="size-3.5" />
            </span>
          ))}
        </div>
        <div className="grid min-w-0 flex-1 grid-cols-2 grid-rows-[1fr_auto] gap-2.5 p-3">
          <div className={cn(panel, "flex flex-col")}>
            <p className="font-semibold">Resolved by AI</p>
            <div className="mt-3 flex flex-1 items-end gap-1.5">
              {BARS.map((height, i) => (
                <span key={i} style={{ height: `${height}%` }} className={cn("flex-1 rounded-t-sm bg-primary/20", i === BARS.length - 1 && "auth-gradient")} />
              ))}
            </div>
          </div>
          <div className={cn(panel, "flex flex-col justify-between gap-1")}>
            <p className="font-semibold">AI employees</p>
            {AGENTS.map(({ name, task, icon: Icon }) => (
              <div key={name} className="flex items-center gap-2">
                <span className="grid size-6 shrink-0 place-items-center rounded-md bg-primary-soft text-primary">
                  <Icon className="size-3" />
                </span>
                <span className="min-w-0 flex-1 truncate leading-tight">
                  <span className="block truncate font-semibold">{name}</span>
                  <span className="text-ink-500">{task}</span>
                </span>
                <span className="size-1.5 rounded-full bg-success-500" />
              </div>
            ))}
          </div>
          <div className={cn(panel, "col-span-2 flex items-center gap-2 py-2.5 pr-40")}>
            {STEPS.map(({ label, icon: Icon }, i) => (
              <span key={label} className="contents">
                {i > 0 && <span className="h-px min-w-2 flex-1 bg-primary/30" />}
                <span className="flex items-center gap-1.5 whitespace-nowrap font-medium">
                  <Icon className="size-3 text-primary" />
                  {label}
                </span>
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="auth-gradient absolute bottom-0 right-0 flex items-center gap-2.5 rounded-xl px-3 py-2.5 font-semibold text-white shadow-lg motion-safe:animate-float">
        <Mic className="size-3.5" />
        <span>Voice call</span>
        <span className="flex h-5 items-center gap-0.5">
          {WAVE.map((height, i) => (
            <span key={i} style={{ height }} className="w-0.5 rounded-full bg-white/80" />
          ))}
        </span>
      </div>
    </div>
  );
}
