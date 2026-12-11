"use client";

import * as React from "react";
import { Button, Card, Code, Label, ThemeModeSelect, cn, radiusPresets, themeAccents, useTheme } from "@wavenexa/ui-components";
import { Check } from "lucide-react";
import { Demo, Section } from "./section";

export function ThemeSection() {
  const { accent, setAccent, radius, setRadius, resolvedMode } = useTheme();
  return (
    <Section
      id="theme"
      eyebrow="Theming"
      title="Dark mode & theme configuration"
      description="Mode (light / dark / system) is persisted without a flash on load. Accent and radius presets swap CSS variables at runtime, and arbitrary token overrides allow white-labelling per organization."
    >
      <div className="grid gap-6 lg:grid-cols-2">
        <Demo title="Live configurator">
          <div className="space-y-6">
            <div className="space-y-2.5">
              <Label>Mode</Label>
              <ThemeModeSelect />
            </div>
            <div className="space-y-2.5">
              <Label>Accent</Label>
              <div className="flex flex-wrap gap-2">
                {themeAccents.map((a) => (
                  <button
                    key={a.value}
                    type="button"
                    onClick={() => setAccent(a.value)}
                    aria-pressed={accent === a.value}
                    className={cn(
                      "flex h-9 items-center gap-2 rounded-lg border px-3 text-xs font-semibold transition-colors",
                      accent === a.value ? "border-foreground/30 bg-muted" : "border-border hover:bg-muted",
                    )}
                  >
                    <span className="grid size-4 place-items-center rounded-full text-white" style={{ background: a.swatch }}>
                      {accent === a.value && <Check className="size-2.5" strokeWidth={3} />}
                    </span>
                    {a.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2.5">
              <Label>Radius</Label>
              <div className="flex gap-2">
                {radiusPresets.map((r) => (
                  <Button key={r.value} size="sm" variant={radius === r.value ? "soft" : "outline"} onClick={() => setRadius(r.value)}>
                    {r.label}
                  </Button>
                ))}
              </div>
            </div>
            <p className="font-mono text-2xs text-muted-foreground">
              resolved: {resolvedMode ?? "…"} · accent: {accent} · radius: {radius}rem
            </p>
          </div>
        </Demo>
        <Demo title="Preview">
          <Card variant="elevated" className="gap-4">
            <p className="text-lg font-bold">Upgrade to Scale</p>
            <p className="text-sm text-muted-foreground">Unlimited agents, priority routing and advanced analytics.</p>
            <div className="flex gap-2">
              <Button>Upgrade</Button>
              <Button variant="soft">Compare plans</Button>
            </div>
          </Card>
        </Demo>
      </div>
      <Demo title="Usage">
        <pre className="overflow-x-auto rounded-xl bg-ink-950 p-5 font-mono text-xs leading-relaxed text-ink-200 scrollbar-thin">
{`// app/layout.tsx
import { ThemeProvider, Toaster } from "@wavenexa/ui-components";

<html lang="en" suppressHydrationWarning>
  <body>
    <ThemeProvider config={{ defaultMode: "system", accent: "violet", radius: 0.75,
                             tokens: { "--primary": org.brandColor } }}>
      {children}
      <Toaster />
    </ThemeProvider>
  </body>
</html>

// any client component
const { mode, setMode, accent, setAccent } = useTheme();`}
        </pre>
        <p className="mt-3 text-sm text-muted-foreground">
          Global CSS: <Code>@import &quot;@wavenexa/ui-components/styles.css&quot;;</Code>
        </p>
      </Demo>
    </Section>
  );
}
