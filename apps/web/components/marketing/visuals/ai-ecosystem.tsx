import type { CSSProperties } from "react";
import { AudioLines, BookOpen, Bot, ChartNoAxesCombined, CheckCheck, MessageCircle, PhoneCall, Sparkles, Workflow } from "lucide-react";
import type { LucideIcon } from "lucide-react";

type Node = { label: string; icon: LucideIcon; angle: number; ring: "inner" | "outer" };

const nodes: Node[] = [
  { label: "Voice AI", icon: AudioLines, angle: -90, ring: "outer" },
  { label: "WhatsApp", icon: MessageCircle, angle: -18, ring: "outer" },
  { label: "Workflows", icon: Workflow, angle: 54, ring: "outer" },
  { label: "Analytics", icon: ChartNoAxesCombined, angle: 126, ring: "outer" },
  { label: "Knowledge", icon: BookOpen, angle: 198, ring: "outer" },
  { label: "Agents", icon: Bot, angle: 30, ring: "inner" },
];

/** Ring radii as a percentage of the square stage. */
const RADIUS = { inner: 24, outer: 41 } as const;

function polar(angle: number, r: number) {
  const rad = (angle * Math.PI) / 180;
  return { x: 50 + r * Math.cos(rad), y: 50 + r * Math.sin(rad) };
}

/**
 * Hero illustration: the WaveNexa core with its product "planets" orbiting slowly,
 * data pulses travelling along the connections and live event toasts.
 * Purely decorative, so it is hidden from assistive technology. Every loop is a CSS animation ("Hero
 * illustration" in globals.css): no JavaScript ships for it, and reduced motion shows the still picture.
 */
export function AiEcosystem() {
  return (
    <div aria-hidden className="relative mx-auto aspect-square w-full max-w-[560px] select-none">
      {/* glow */}
      <div className="absolute inset-[18%] rounded-full bg-primary/20 blur-3xl" />
      <div className="absolute inset-[30%] rounded-full bg-sky-brand-400/25 blur-2xl" />

      {/* static rings */}
      <svg viewBox="0 0 100 100" className="absolute inset-0 size-full">
        <defs>
          <linearGradient id="eco-ring" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--color-sky-brand-400)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--primary)" stopOpacity="0.15" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={RADIUS.outer} fill="none" stroke="url(#eco-ring)" strokeWidth="0.3" />
        <circle cx="50" cy="50" r={RADIUS.inner} fill="none" stroke="url(#eco-ring)" strokeWidth="0.3" strokeDasharray="1 1.4" />
        <circle cx="50" cy="50" r="48.5" fill="none" stroke="var(--primary)" strokeOpacity="0.07" strokeWidth="0.25" />
      </svg>

      {/* orbiting layer */}
      <div className="eco-orbit absolute inset-0">
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full overflow-visible">
          {nodes.map((n, i) => {
            const p = polar(n.angle, RADIUS[n.ring]);
            return (
              <g key={n.label}>
                <line x1="50" y1="50" x2={p.x} y2={p.y} stroke="var(--primary)" strokeOpacity="0.16" strokeWidth="0.25" />
                <circle
                  cx="50"
                  cy="50"
                  r="0.7"
                  fill="var(--primary)"
                  className="eco-pulse"
                  style={{ "--dx": `${p.x - 50}px`, "--dy": `${p.y - 50}px`, animationDelay: `${i * 0.55}s` } as CSSProperties}
                />
              </g>
            );
          })}
        </svg>

        {nodes.map((n, i) => {
          const p = polar(n.angle, RADIUS[n.ring]);
          const Icon = n.icon;
          return (
            <div key={n.label} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <div className="eco-orbit-counter">
                <div
                  className="eco-pop glass-card flex items-center gap-2 rounded-2xl px-2.5 py-2 sm:px-3"
                  style={{ animationDelay: `${0.4 + i * 0.08}s` }}
                >
                  <span className="grid size-7 place-items-center rounded-lg bg-brand-gradient text-white shadow-glow sm:size-8">
                    <Icon className="size-3.5 sm:size-4" />
                  </span>
                  <span className="hidden pr-1 text-xs font-semibold text-foreground sm:inline">{n.label}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* core */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <span className="eco-ripple absolute inset-0 rounded-[28px] border border-primary/40" />
        <span className="eco-ripple absolute inset-0 rounded-[28px] border border-primary/30" style={{ animationDelay: "1.4s" }} />
        <div
          className="eco-pop relative grid size-20 place-items-center rounded-[28px] bg-brand-gradient shadow-glow-lg sm:size-24"
        >
          <span className="flex h-9 items-end gap-[5px] sm:h-10">
            {[0.45, 0.85, 1, 0.65, 0.4].map((h, i) => (
              <span
                key={i}
                className="eco-bar w-[5px] origin-bottom rounded-full bg-white"
                style={{ height: `${h * 100}%`, opacity: 0.6 + h * 0.4, animationDelay: `${i * 0.12}s` }}
              />
            ))}
          </span>
        </div>
      </div>

      {/* live event toasts */}
      <EventToast className="left-0 top-[1%] sm:left-[-4%]" delay={1.1} icon={PhoneCall} title="Call resolved" meta="Billing · 1m 12s" />
      <EventToast className="bottom-[1%] right-0 sm:right-[-4%]" delay={1.6} icon={CheckCheck} title="Order #4821 paid" meta="via WhatsApp" />
      <EventToast className="bottom-[1%] left-[-4%] hidden sm:flex" delay={2.1} icon={Sparkles} title="Answer cited" meta="Refund policy v3" />
    </div>
  );
}

function EventToast({
  className,
  delay,
  icon: Icon,
  title,
  meta,
}: {
  className: string;
  delay: number;
  icon: LucideIcon;
  title: string;
  meta: string;
}) {
  return (
    <div
      className={`eco-toast glass-card absolute flex items-center gap-2.5 rounded-xl px-3 py-2 ${className}`}
      style={{ animationDelay: `${delay}s, ${delay + 0.4}s` }}
    >
      <span className="grid size-7 place-items-center rounded-lg bg-success/12 text-success-700">
        <Icon className="size-3.5" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-xs font-semibold text-foreground">{title}</span>
        <span className="text-[11px] text-muted-foreground">{meta}</span>
      </span>
    </div>
  );
}
