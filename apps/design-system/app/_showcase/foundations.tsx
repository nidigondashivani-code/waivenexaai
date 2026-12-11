"use client";

import * as React from "react";
import { Badge, Button, Card, Heading, Kbd, Reveal, Stagger, StaggerItem, Text, cn, useBreakpoint } from "@wavenexa/ui-components";
import { breakpoints, duration, fontSize, palette, shadows, spacing } from "@wavenexa/ui-components/tokens";
import { Demo, Section } from "./section";

const textClass: Record<keyof typeof fontSize, string> = {
  "7xl": "text-7xl", "6xl": "text-6xl", "5xl": "text-5xl", "4xl": "text-4xl", "3xl": "text-3xl", "2xl": "text-2xl",
  xl: "text-xl", lg: "text-lg", base: "text-base", sm: "text-sm", xs: "text-xs", "2xs": "text-2xs",
};

export function TypographySection() {
  const scale: (keyof typeof fontSize)[] = ["7xl", "6xl", "5xl", "4xl", "3xl", "2xl", "xl", "lg", "base", "sm", "xs", "2xs"];
  return (
    <Section id="typography" eyebrow="Foundations" title="Typography" description="Manrope for UI and display, DM Mono for labels, data and code. Large sizes tighten their tracking automatically.">
      <Demo title="Semantic headings">
        <div className="space-y-4">
          <Heading size="display-lg">
            Your AI <span className="text-gradient">operating system</span>
          </Heading>
          <Heading size="h1">Heading 1 — Revenue overview</Heading>
          <Heading size="h2">Heading 2 — Active campaigns</Heading>
          <Heading size="h3">Heading 3 — Voice agents</Heading>
          <Heading size="h4">Heading 4 — Call transcripts</Heading>
          <Text size="base" tone="muted" className="max-w-2xl">
            Body text sits at 14–16px with generous line height for long-form reading. Muted tone is used for supporting copy and metadata.
          </Text>
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs text-muted-foreground">
            <span>DM Mono · 0123456789</span>
            <Kbd>⌘</Kbd>
            <Kbd>K</Kbd>
          </div>
        </div>
      </Demo>
      <Demo title="Type scale">
        <div className="divide-y divide-border">
          {scale.map((key) => (
            <div key={key} className="flex items-baseline gap-6 py-3">
              <span className="w-24 shrink-0 font-mono text-2xs text-muted-foreground">
                text-{key} · {fontSize[key].size}
              </span>
              <span className={cn("truncate font-bold", textClass[key])}>Intelligent conversations</span>
            </div>
          ))}
        </div>
      </Demo>
    </Section>
  );
}

function Swatch({ name, value, className }: { name: string; value: string; className?: string }) {
  return (
    <div className="min-w-0">
      <div className={cn("h-12 rounded-lg border border-black/5", className)} style={{ background: value }} />
      <div className="mt-1.5 truncate font-mono text-2xs text-muted-foreground">
        {name}
        <br />
        {value}
      </div>
    </div>
  );
}

const semantic = [
  ["background", "bg-background"],
  ["surface", "bg-surface"],
  ["primary", "bg-primary"],
  ["primary-soft", "bg-primary-soft"],
  ["secondary", "bg-secondary"],
  ["muted", "bg-muted"],
  ["accent", "bg-accent"],
  ["success", "bg-success"],
  ["warning", "bg-warning"],
  ["destructive", "bg-destructive"],
  ["info", "bg-info"],
  ["border", "bg-border"],
] as const;

export function ColorSection() {
  return (
    <Section id="colors" eyebrow="Foundations" title="Color palette" description="Primitive scales feed semantic roles. Components only use semantic roles, so dark mode and accent presets restyle everything at once.">
      <Demo title="Semantic roles (theme-aware)">
        <div className="grid grid-cols-3 gap-4 sm:grid-cols-4 lg:grid-cols-6">
          {semantic.map(([name, cls]) => (
            <div key={name}>
              <div className={cn("h-12 rounded-lg border border-border", cls)} />
              <div className="mt-1.5 font-mono text-2xs text-muted-foreground">{name}</div>
            </div>
          ))}
        </div>
      </Demo>
      {(["brand", "skyBrand", "ink"] as const).map((scale) => (
        <Demo key={scale} title={`${scale} scale`}>
          <div className="grid grid-cols-4 gap-3 sm:grid-cols-6 lg:grid-cols-11">
            {Object.entries(palette[scale]).map(([step, hex]) => (
              <Swatch key={step} name={step} value={hex} />
            ))}
          </div>
        </Demo>
      ))}
      <Demo title="Status">
        <div className="grid grid-cols-3 gap-3 sm:grid-cols-5">
          {(["success", "warning", "danger"] as const).flatMap((s) =>
            Object.entries(palette[s]).map(([step, hex]) => <Swatch key={s + step} name={`${s}-${step}`} value={hex} />),
          )}
        </div>
      </Demo>
    </Section>
  );
}

export function SpacingSection() {
  const steps = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 24] as const;
  return (
    <Section id="spacing" eyebrow="Foundations" title="Spacing & radius" description="A 4px grid. Use multiples of 4 for padding, gaps and layout; radius scales from one --radius token.">
      <Demo title="Spacing scale">
        <div className="space-y-2">
          {steps.map((s) => (
            <div key={s} className="flex items-center gap-4">
              <span className="w-28 font-mono text-2xs text-muted-foreground">
                {s} · {spacing[s]}
              </span>
              <div className="h-3 rounded-sm bg-primary/80" style={{ width: spacing[s] }} />
            </div>
          ))}
        </div>
      </Demo>
      <Demo title="Radius">
        <div className="flex flex-wrap gap-5">
          {["rounded-xs", "rounded-sm", "rounded-md", "rounded-lg", "rounded-xl", "rounded-2xl", "rounded-3xl", "rounded-full"].map((r) => (
            <div key={r} className="text-center">
              <div className={cn("size-16 border-2 border-primary/50 bg-primary-soft", r)} />
              <div className="mt-1.5 font-mono text-2xs text-muted-foreground">{r.replace("rounded-", "")}</div>
            </div>
          ))}
        </div>
      </Demo>
    </Section>
  );
}

export function ShadowSection() {
  return (
    <Section id="shadows" eyebrow="Foundations" title="Shadows & elevation" description="Soft, ink-tinted shadows. Elevation rises from cards (sm) to dropdowns (lg) to dialogs (xl). Glow is reserved for primary actions.">
      <div className="grid grid-cols-2 gap-6 rounded-2xl bg-muted/50 p-8 sm:grid-cols-4">
        {(Object.keys(shadows) as (keyof typeof shadows)[]).map((key) => {
          const cls = { xs: "shadow-xs", sm: "shadow-sm", md: "shadow-md", lg: "shadow-lg", xl: "shadow-xl", "2xl": "shadow-2xl", glow: "shadow-glow", glowLg: "shadow-glow-lg" }[key];
          return (
            <div key={key} className={cn("grid h-24 place-items-center rounded-xl bg-card font-mono text-xs text-muted-foreground", cls)}>
              {cls}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

export function BreakpointSection() {
  const bps = Object.entries(breakpoints) as [keyof typeof breakpoints, number][];
  const active = {
    xs: useBreakpoint("xs"),
    sm: useBreakpoint("sm"),
    md: useBreakpoint("md"),
    lg: useBreakpoint("lg"),
    xl: useBreakpoint("xl"),
    "2xl": useBreakpoint("2xl"),
    "3xl": useBreakpoint("3xl"),
  };
  return (
    <Section id="breakpoints" eyebrow="Foundations" title="Responsive breakpoints" description="Mobile-first. Prefix utilities with xs: … 3xl:, or use useBreakpoint() / useIsMobile() in components. Resize the window to see which are active.">
      <Demo>
        <div className="grid gap-2">
          {bps.map(([name, px]) => (
            <div key={name} className="flex items-center gap-4">
              <span className="w-20 font-mono text-xs">{name}:</span>
              <div className="relative h-7 flex-1 overflow-hidden rounded-md bg-muted">
                <div
                  className={cn("flex h-full items-center rounded-md px-2 font-mono text-2xs transition-colors", active[name] ? "bg-primary text-primary-foreground" : "bg-ink-300/50 text-muted-foreground")}
                  style={{ width: `${(px / 1920) * 100}%` }}
                >
                  ≥ {px}px
                </div>
              </div>
              <Badge variant={active[name] ? "success" : "secondary"} size="sm" dot>
                {active[name] ? "active" : "inactive"}
              </Badge>
            </div>
          ))}
        </div>
      </Demo>
    </Section>
  );
}

export function MotionSection() {
  const [key, setKey] = React.useState(0);
  return (
    <Section id="animations" eyebrow="Foundations" title="Animations" description="Framer Motion presets share durations and springs with the CSS tokens. Everything respects prefers-reduced-motion.">
      <div className="flex flex-wrap gap-2 font-mono text-2xs text-muted-foreground">
        {Object.entries(duration).map(([k, v]) => (
          <Badge key={k} variant="outline">
            {k} · {v * 1000}ms
          </Badge>
        ))}
      </div>
      <Demo title="Reveal presets & stagger">
        <div className="mb-5 flex justify-end">
          <Button size="sm" variant="outline" onClick={() => setKey((k) => k + 1)}>
            Replay
          </Button>
        </div>
        <div key={key} className="grid gap-4 sm:grid-cols-3">
          {(["fadeUp", "scaleIn", "slideInLeft"] as const).map((preset, i) => (
            <Reveal key={preset} preset={preset} delay={i * 0.1}>
              <Card padding="md" className="h-full">
                <p className="font-mono text-xs text-primary">{preset}</p>
                <p className="text-sm text-muted-foreground">Entrance animation preset.</p>
              </Card>
            </Reveal>
          ))}
        </div>
        <Stagger key={`s${key}`} className="mt-4 grid grid-cols-4 gap-3 sm:grid-cols-8" interval={0.05}>
          {Array.from({ length: 8 }, (_, i) => (
            <StaggerItem key={i} preset="scaleIn" className="h-14 rounded-xl bg-brand-gradient opacity-80" />
          ))}
        </Stagger>
      </Demo>
      <Demo title="CSS keyframe utilities">
        <div className="flex flex-wrap items-center gap-8">
          <div className="h-10 w-40 rounded-lg bg-muted bg-[linear-gradient(90deg,transparent,color-mix(in_oklab,var(--surface)_70%,transparent),transparent)] bg-size-[200%_100%] animate-shimmer" />
          <div className="size-10 rounded-full bg-primary animate-pulse-soft" />
          <div className="size-10 rounded-xl bg-brand-gradient animate-float" />
          <span className="relative flex size-3">
            <span className="absolute inline-flex size-full rounded-full bg-success opacity-75 animate-ping-slow" />
            <span className="relative inline-flex size-3 rounded-full bg-success" />
          </span>
        </div>
      </Demo>
    </Section>
  );
}
