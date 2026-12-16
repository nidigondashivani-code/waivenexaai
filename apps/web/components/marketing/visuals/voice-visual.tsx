"use client";

import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { AudioLines, Mic, PhoneOff, Smile, Zap } from "lucide-react";
import { cn } from "@wavenexa/ui-components";
import { VisualFrame } from "@/components/marketing/feature-split";
import { useSequence } from "./use-sequence";

const transcript = [
  { who: "caller", text: "Hi, I was charged twice for my March bill." },
  { who: "agent", text: "Sorry about that, Maya. I can see two payments of $84.20 on March 3rd." },
  { who: "caller", text: "Yes, that's it. Can you fix it?" },
  { who: "agent", text: "Done. I've refunded the duplicate. You'll see it in 3–5 days. Anything else?" },
] as const;

const BARS = 36;

// Match the browser's CSS serialization so the server and hydration styles agree.
const barHeights = Array.from({ length: BARS }, (_, i) => {
  const base = 0.25 + 0.6 * Math.abs(Math.sin(i * 0.7) * Math.cos(i * 0.23));
  return `${Number((base * 100).toFixed(4))}%`;
});

export function VoiceVisual() {
  const { ref, step, reduce } = useSequence<HTMLDivElement>(transcript.length, { interval: 1700, hold: 3200 });
  const speaking = step > 0 && step <= transcript.length ? transcript[step - 1]!.who : null;

  return (
    <VisualFrame title="Live call · +1 (415) ••• 0192">
      <div ref={ref} className="flex flex-col gap-5 p-5 sm:p-6">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="grid size-11 place-items-center rounded-full bg-gradient-to-br from-sky-brand-300 to-primary text-sm font-bold text-white">MK</span>
            <div className="leading-tight">
              <div className="text-sm font-bold text-foreground">Maya Kapoor</div>
              <div className="text-xs text-muted-foreground">Premium customer · Billing</div>
            </div>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-danger-50 px-2.5 py-1 text-[11px] font-semibold text-danger-700">
            <span className="size-1.5 animate-pulse rounded-full bg-danger-500" /> LIVE 01:24
          </span>
        </div>

        {/* waveform */}
        <div className="flex h-20 items-center justify-center gap-[3px] rounded-2xl border border-primary/10 bg-gradient-to-b from-primary-soft/50 to-white px-4">
          {barHeights.map((height, i) => {
            const isAgent = speaking === "agent";
            return (
              <m.span
                key={i}
                className={cn("w-[3px] rounded-full", isAgent ? "bg-primary" : "bg-sky-brand-400")}
                style={{ height }}
                animate={reduce || !speaking ? { scaleY: 0.35 } : { scaleY: [0.3, 1, 0.45, 0.9, 0.3] }}
                transition={{ duration: 1.2, repeat: reduce || !speaking ? 0 : Infinity, delay: (i % 7) * 0.06, ease: "easeInOut" }}
              />
            );
          })}
        </div>

        {/* transcript */}
        <ol className="flex min-h-[210px] flex-col gap-2.5">
          <AnimatePresence initial={false}>
            {transcript.slice(0, step).map((line, i) => (
              <m.li
                key={i}
                layout
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.35 }}
                className={cn(
                  "max-w-[85%] rounded-2xl px-3.5 py-2 text-[13px] leading-snug",
                  line.who === "agent" ? "self-end rounded-br-md bg-primary text-white" : "self-start rounded-bl-md bg-muted text-foreground",
                )}
              >
                {line.text}
              </m.li>
            ))}
          </AnimatePresence>
        </ol>

        <div className="flex flex-wrap items-center gap-2 border-t border-primary/10 pt-4">
          <Chip icon={Zap}>410 ms latency</Chip>
          <Chip icon={Smile}>Sentiment: positive</Chip>
          <Chip icon={AudioLines}>Voice: Aria</Chip>
          <span className="ml-auto flex gap-2">
            <span className="grid size-9 place-items-center rounded-full bg-muted text-muted-foreground">
              <Mic className="size-4" />
            </span>
            <span className="grid size-9 place-items-center rounded-full bg-danger-500 text-white">
              <PhoneOff className="size-4" />
            </span>
          </span>
        </div>
      </div>
    </VisualFrame>
  );
}

function Chip({ icon: Icon, children }: { icon: typeof Zap; children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-primary/12 bg-white px-2.5 py-1 text-[11px] font-medium text-foreground">
      <Icon className="size-3 text-primary" />
      {children}
    </span>
  );
}
