"use client";

import * as React from "react";
import { MotionConfig } from "framer-motion";
import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from "next-themes";
import { defineTheme, type ThemeAccent, type ThemeConfig, type ThemeMode } from "./config";

interface ThemeSettingsContextValue {
  accent: ThemeAccent;
  setAccent: (accent: ThemeAccent) => void;
  radius: number;
  setRadius: (radius: number) => void;
}

const ThemeSettingsContext = React.createContext<ThemeSettingsContextValue | null>(null);

export interface ThemeProviderProps {
  children: React.ReactNode;
  config?: Partial<ThemeConfig>;
  /** localStorage key used to persist the mode. */
  storageKey?: string;
  /** Render this mode regardless of the saved preference (e.g. light-only marketing pages). The saved choice is kept. */
  forcedTheme?: "light" | "dark";
}

/**
 * Provides light/dark mode (next-themes, no flash on load), accent + radius presets,
 * token overrides, and a reduced-motion-aware Framer Motion config.
 *
 * Place it inside <body> and add `suppressHydrationWarning` to <html>.
 */
export function ThemeProvider({ children, config, storageKey = "wavenexa-theme", forcedTheme }: ThemeProviderProps) {
  const theme = React.useMemo(() => defineTheme(config), [config]);
  const [accent, setAccent] = React.useState<ThemeAccent>(theme.accent);
  const [radius, setRadius] = React.useState<number>(theme.radius);

  React.useEffect(() => setAccent(theme.accent), [theme.accent]);
  React.useEffect(() => setRadius(theme.radius), [theme.radius]);

  React.useEffect(() => {
    const root = document.documentElement;
    if (accent === "violet") root.removeAttribute("data-accent");
    else root.setAttribute("data-accent", accent);
  }, [accent]);

  React.useEffect(() => {
    const root = document.documentElement;
    root.style.setProperty("--radius", `${radius}rem`);
    const entries = Object.entries(theme.tokens ?? {});
    for (const [key, value] of entries) if (value) root.style.setProperty(key, value);
    return () => {
      for (const [key] of entries) root.style.removeProperty(key);
    };
  }, [radius, theme.tokens]);

  const settings = React.useMemo(() => ({ accent, setAccent, radius, setRadius }), [accent, radius]);

  return (
    <NextThemesProvider
      attribute="class"
      defaultTheme={theme.defaultMode}
      enableSystem
      disableTransitionOnChange
      storageKey={storageKey}
      forcedTheme={forcedTheme}
    >
      <ThemeSettingsContext.Provider value={settings}>
        <MotionConfig reducedMotion="user">{children}</MotionConfig>
      </ThemeSettingsContext.Provider>
    </NextThemesProvider>
  );
}

const noopSubscribe = () => () => {};

/** Read and change the current mode, accent and radius. */
export function useTheme() {
  const { theme, setTheme, resolvedTheme, systemTheme } = useNextTheme();
  const settings = React.useContext(ThemeSettingsContext);
  // The stored / system theme is only known in the browser: report it after mount so
  // server and first client render agree (no hydration mismatch).
  const mounted = React.useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  if (!settings) throw new Error("useTheme must be used within <ThemeProvider>");
  return {
    /** Selected mode; "system" until mounted. */
    mode: (mounted ? (theme ?? "system") : "system") as ThemeMode,
    setMode: (mode: ThemeMode) => setTheme(mode),
    /** Effective light/dark; undefined until mounted. */
    resolvedMode: (mounted ? resolvedTheme : undefined) as "light" | "dark" | undefined,
    systemMode: (mounted ? systemTheme : undefined) as "light" | "dark" | undefined,
    mounted,
    ...settings,
  };
}
