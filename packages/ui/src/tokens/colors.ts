/** Primitive palette — mirrors the `@theme` block in styles/globals.css. */
export const palette = {
  brand: {
    50: "#f3f2ff", 100: "#ebe8ff", 200: "#d9d4ff", 300: "#bdb4fb", 400: "#9a8ef1", 500: "#7a6ce6",
    600: "#6557dc", 700: "#5546c4", 800: "#463aa0", 900: "#3b347f", 950: "#231e4c",
  },
  skyBrand: {
    50: "#eef8fd", 100: "#d9effa", 200: "#b6e0f5", 300: "#8fcfee", 400: "#67bde9", 500: "#3fa4dc",
    600: "#2c86bd", 700: "#256b98", 800: "#22597d", 900: "#204a67", 950: "#152f44",
  },
  ink: {
    50: "#f8f8fb", 100: "#f1f0f5", 200: "#e8e7ee", 300: "#d6d4de", 400: "#aaa8b3", 500: "#85838f",
    600: "#676571", 700: "#4d4b57", 800: "#2f2e3b", 900: "#1d1c28", 950: "#121119",
  },
  success: { 50: "#e9f8f0", 100: "#cdeedc", 500: "#39b77e", 600: "#2a9a66", 700: "#217a52" },
  warning: { 50: "#fff7e8", 100: "#ffebc2", 500: "#f0a41c", 600: "#c98410", 700: "#9a640e" },
  danger: { 50: "#fff0f0", 100: "#ffdcdc", 500: "#e5484d", 600: "#cc3439", 700: "#a5282c" },
} as const;

/** Semantic color roles. Values are CSS variables so they follow light/dark mode and accent presets. */
export const semanticColors = {
  background: "var(--background)",
  foreground: "var(--foreground)",
  surface: "var(--surface)",
  card: "var(--card)",
  primary: "var(--primary)",
  primarySoft: "var(--primary-soft)",
  secondary: "var(--secondary)",
  muted: "var(--muted)",
  mutedForeground: "var(--muted-foreground)",
  accent: "var(--accent)",
  destructive: "var(--destructive)",
  success: "var(--success)",
  warning: "var(--warning)",
  info: "var(--info)",
  border: "var(--border)",
  ring: "var(--ring)",
} as const;

/** Ordered series colors for charts. */
export const chartColors = [
  "var(--chart-1)", "var(--chart-2)", "var(--chart-3)", "var(--chart-4)", "var(--chart-5)",
] as const;

export type PaletteScale = keyof typeof palette;
