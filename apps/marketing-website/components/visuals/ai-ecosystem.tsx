"use client";

import * as React from "react";
import { motion, useReducedMotion } from "framer-motion";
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
 * Purely decorative, so it is hidden from assistive technology.
 */
export function AiEcosystem() {
  const reduce = useReducedMotion();
  const spin = reduce ? {} : { animate: { rotate: 360 }, transition: { duration: 90, ease: "linear" as const, repeat: Infinity } };
  const counterSpin = reduce ? {} : { animate: { rotate: -360 }, transition: { duration: 90, ease: "linear" as const, repeat: Infinity } };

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
      <motion.div className="absolute inset-0" {...spin}>
        <svg viewBox="0 0 100 100" className="absolute inset-0 size-full overflow-visible">
          {nodes.map((n, i) => {
            const p = polar(n.angle, RADIUS[n.ring]);
            return (
              <g key={n.label}>
                <line x1="50" y1="50" x2={p.x} y2={p.y} stroke="var(--primary)" strokeOpacity="0.16" strokeWidth="0.25" />
                {!reduce && (
                  <motion.circle
                    r="0.7"
                    fill="var(--primary)"
                    initial={{ cx: 50, cy: 50, opacity: 0 }}
                    animate={{ cx: [50, p.x], cy: [50, p.y], opacity: [0, 1, 0] }}
                    transition={{ duration: 2.4, delay: i * 0.55, repeat: Infinity, repeatDelay: 1.2, ease: "easeInOut" }}
                  />
                )}
              </g>
            );
          })}
        </svg>

        {nodes.map((n, i) => {
          const p = polar(n.angle, RADIUS[n.ring]);
          const Icon = n.icon;
          return (
            <div key={n.label} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${p.x}%`, top: `${p.y}%` }}>
              <motion.div {...counterSpin}>
                <motion.div
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: 0.4 + i * 0.08, type: "spring", stiffness: 260, damping: 20 }}
                  className="glass-card flex items-center gap-2 rounded-2xl px-2.5 py-2 sm:px-3"
                >
                  <span className="grid size-7 place-items-center rounded-lg bg-brand-gradient text-white shadow-glow sm:size-8">
                    <Icon className="size-3.5 sm:size-4" />
                  </span>
                  <span className="hidden pr-1 text-xs font-semibold text-foreground sm:inline">{n.label}</span>
                </motion.div>
              </motion.div>
            </div>
          );
        })}
      </motion.div>

      {/* core */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        {!reduce && (
          <>
            <motion.span
              className="absolute inset-0 rounded-[28px] border border-primary/40"
              animate={{ scale: [1, 1.7], opacity: [0.6, 0] }}
              transition={{ duration: 2.8, repeat: Infinity, ease: "easeOut" }}
            />
            <motion.span
              className="absolute inset-0 rounded-[28px] border border-primary/30"
              animate={{ scale: [1, 1.7], opacity: [0.5, 0] }}
              transition={{ duration: 2.8, delay: 1.4, repeat: Infinity, ease: "easeOut" }}
            />
          </>
        )}
        <motion.div
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 200, damping: 18 }}
          className="relative grid size-20 place-items-center rounded-[28px] bg-brand-gradient shadow-glow-lg sm:size-24"
        >
          <span className="flex h-9 items-end gap-[5px] sm:h-10">
            {[0.45, 0.85, 1, 0.65, 0.4].map((h, i) => (
              <motion.span
                key={i}
                className="w-[5px] origin-bottom rounded-full bg-white"
                style={{ height: `${h * 100}%`, opacity: 0.6 + h * 0.4 }}
                animate={reduce ? undefined : { scaleY: [1, 0.45, 1] }}
                transition={{ duration: 1.1, delay: i * 0.12, repeat: Infinity, ease: "easeInOut" }}
              />
            ))}
          </span>
        </motion.div>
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
  const reduce = useReducedMotion();
  return (
    <motion.div
      initial={{ opacity: 0, y: 12, scale: 0.95 }}
      animate={{ opacity: 1, y: reduce ? 0 : [0, -6, 0], scale: 1 }}
      transition={{
        opacity: { delay, duration: 0.4 },
        scale: { delay, duration: 0.4 },
        y: { delay: delay + 0.4, duration: 5, repeat: Infinity, ease: "easeInOut" },
      }}
      className={`glass-card absolute flex items-center gap-2.5 rounded-xl px-3 py-2 ${className}`}
    >
      <span className="grid size-7 place-items-center rounded-lg bg-success/12 text-success-700">
        <Icon className="size-3.5" />
      </span>
      <span className="flex flex-col leading-tight">
        <span className="text-xs font-semibold text-foreground">{title}</span>
        <span className="text-[11px] text-muted-foreground">{meta}</span>
      </span>
    </motion.div>
  );
}
