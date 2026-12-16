"use client";

import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { BadgeCheck, CheckCheck, ChevronLeft, Phone, ShoppingBag } from "lucide-react";
import { cn } from "@wavenexa/ui-components";
import { useSequence } from "./use-sequence";

type Msg =
  | { kind: "text"; from: "user" | "bot"; text: string; time: string }
  | { kind: "product"; time: string }
  | { kind: "paid"; time: string };

const messages: Msg[] = [
  { kind: "text", from: "user", text: "Hi! Do you have the Aero running shoes in size 9?", time: "10:41" },
  { kind: "text", from: "bot", text: "Yes! Two colours are in stock in size 9.", time: "10:41" },
  { kind: "product", time: "10:41" },
  { kind: "text", from: "user", text: "The blue one please", time: "10:42" },
  { kind: "paid", time: "10:42" },
];

/** Phone mock-up of a WhatsApp commerce conversation. */
export function WhatsAppVisual() {
  const { ref, step } = useSequence<HTMLDivElement>(messages.length, { interval: 1300, hold: 3400 });
  const next = messages[step];
  const typing = !!next && !(next.kind === "text" && next.from === "user");

  return (
    <div aria-hidden ref={ref} className="relative mx-auto w-full max-w-[340px]">
      <div className="rounded-[2.6rem] border border-ink-200 bg-ink-900 p-2.5 shadow-2xl">
        <div className="overflow-hidden rounded-[2.1rem] bg-[#eef3f9]">
          <div className="flex items-center gap-2.5 bg-primary px-4 pb-3 pt-6 text-white">
            <ChevronLeft className="size-5 opacity-80" />
            <span className="grid size-9 place-items-center rounded-full bg-white/20 text-sm font-bold">A</span>
            <span className="flex-1 leading-tight">
              <span className="flex items-center gap-1 text-sm font-semibold">
                Aero Sports <BadgeCheck className="size-3.5" />
              </span>
              <span className="text-[11px] opacity-80">{typing ? "typing…" : "online"}</span>
            </span>
            <Phone className="size-4 opacity-80" />
          </div>

          <ol className="flex h-[430px] flex-col justify-end gap-2 bg-dot-grid px-3 py-4">
            <AnimatePresence initial={false}>
              {messages.slice(0, step).map((msg, i) => (
                <m.li
                  key={i}
                  layout
                  initial={{ opacity: 0, y: 12, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.3 }}
                  className={cn("flex", msg.kind === "text" && msg.from === "user" ? "justify-end" : "justify-start")}
                >
                  <Bubble msg={msg} />
                </m.li>
              ))}
            </AnimatePresence>
          </ol>

          <div className="flex items-center gap-2 border-t border-ink-200/60 bg-white px-3 py-2.5">
            <span className="flex-1 rounded-full bg-muted px-3.5 py-2 text-xs text-muted-foreground">Message</span>
            <span className="grid size-8 place-items-center rounded-full bg-primary text-white">
              <svg viewBox="0 0 24 24" className="size-4 fill-current"><path d="M3 20v-6l8-2-8-2V4l19 8z" /></svg>
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Bubble({ msg }: { msg: Msg }) {
  const meta = (time: string, read = false) => (
    <span className="ml-2 inline-flex translate-y-0.5 items-center gap-0.5 text-[10px] text-muted-foreground">
      {time}
      {read && <CheckCheck className="size-3 text-sky-brand-500" />}
    </span>
  );

  if (msg.kind === "text") {
    const user = msg.from === "user";
    return (
      <div className={cn("max-w-[82%] rounded-2xl px-3 py-2 text-[13px] leading-snug shadow-xs", user ? "rounded-br-sm bg-primary-soft text-foreground" : "rounded-bl-sm bg-white text-foreground")}>
        {msg.text}
        {meta(msg.time, user)}
      </div>
    );
  }
  if (msg.kind === "product") {
    return (
      <div className="flex gap-2">
        {[
          { c: "from-sky-brand-300 to-primary", n: "Aero Blue", p: "₹2,499" },
          { c: "from-ink-300 to-ink-600", n: "Aero Graphite", p: "₹2,499" },
        ].map((p) => (
          <div key={p.n} className="w-[118px] overflow-hidden rounded-xl bg-white shadow-xs">
            <div className={cn("grid h-16 place-items-center bg-gradient-to-br text-white", p.c)}>
              <ShoppingBag className="size-6" />
            </div>
            <div className="p-2">
              <div className="text-[11px] font-semibold text-foreground">{p.n}</div>
              <div className="text-[11px] text-muted-foreground">{p.p}</div>
              <div className="mt-1.5 rounded-md border border-primary/20 py-1 text-center text-[10px] font-semibold text-primary">Select</div>
            </div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="max-w-[82%] rounded-2xl rounded-bl-sm bg-white px-3 py-2.5 text-[13px] shadow-xs">
      <div className="font-semibold text-foreground">Order #4821 · Aero Blue, size 9</div>
      <div className="mt-0.5 text-muted-foreground">Total ₹2,499 · Delivery Thursday</div>
      <div className="mt-2 rounded-lg bg-success/12 py-1.5 text-center text-xs font-semibold text-success-700">✓ Paid via UPI</div>
      {meta(msg.time)}
    </div>
  );
}
