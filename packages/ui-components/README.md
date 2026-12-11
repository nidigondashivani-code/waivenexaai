# @wavenexa/ui-components

The WaveNexa AI design system: design tokens, theming, and a reusable component library built with
**shadcn/ui patterns**, **Tailwind CSS v4**, **Radix UI** primitives and **Framer Motion**.
Presentational only: there is no business logic, data fetching or validation rules in this package.

Live style guide: `apps/design-system` (`npm run dev:ds` → http://localhost:3100).

## Setup in an app (Next.js)

```bash
npm install @wavenexa/ui-components framer-motion   # workspace dependency
npm install -D tailwindcss @tailwindcss/postcss
```

```js
// next.config.ts
export default { transpilePackages: ["@wavenexa/ui-components"] };
// postcss.config.mjs
export default { plugins: { "@tailwindcss/postcss": {} } };
```

```css
/* app/globals.css */
@import "@wavenexa/ui-components/styles.css";
@source "./";            /* scan the app's own files */
```

```tsx
// app/layout.tsx
import { DM_Mono, Manrope } from "next/font/google";
import { ThemeProvider, Toaster } from "@wavenexa/ui-components";

const manrope = Manrope({ subsets: ["latin"], variable: "--font-manrope" });
const dmMono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], variable: "--font-dm-mono" });

<html lang="en" suppressHydrationWarning className={`${manrope.variable} ${dmMono.variable}`}>
  <body>
    <ThemeProvider config={{ defaultMode: "system", accent: "violet" }}>
      {children}
      <Toaster />
    </ThemeProvider>
  </body>
</html>
```

## Entry points

| Import | Contents |
| --- | --- |
| `@wavenexa/ui-components` | Components, theme, motion primitives, hooks, `cn()` |
| `@wavenexa/ui-components/styles.css` | Tailwind v4 theme: tokens, light/dark, accents, base, utilities |
| `@wavenexa/ui-components/icons` | Lucide icon set + `Icon`, `IconTile`, `Logo` |
| `@wavenexa/ui-components/charts` | `ChartContainer` + `AreaChart`, `BarChart`, `LineChart`, `DonutChart`, `Sparkline` (Recharts) |
| `@wavenexa/ui-components/tokens` | Tokens as TS constants (palette, type scale, spacing, shadows, breakpoints, motion) |
| `@wavenexa/ui-components/motion` | Framer Motion variants, `Reveal`, `Stagger`, `SwitchTransition` |

## Foundations

| Area | Where | Notes |
| --- | --- | --- |
| Typography | `--font-sans/display/mono`, `text-2xs … text-7xl` | Manrope + DM Mono. Large sizes carry negative tracking. `Heading`, `Text`, `Eyebrow`, `Code`, `Kbd`. |
| Spacing | `--spacing: 0.25rem` | 4px grid. Layout vars: `--header-height`, `--sidebar-width`, `--content-max-width`. |
| Color | `brand-*`, `sky-brand-*`, `ink-*`, `success/warning/danger/info-*` | Components use **semantic** roles only (`bg-primary`, `text-muted-foreground`, `border-border` …). |
| Radius | `--radius` → `rounded-xs … rounded-3xl` | One knob scales all corners. |
| Shadows | `shadow-xs … shadow-2xl`, `shadow-glow(-lg)` | Ink-tinted; black in dark mode. |
| Breakpoints | `xs 480 · sm 640 · md 768 · lg 1024 · xl 1280 · 2xl 1536 · 3xl 1920` | `useBreakpoint("lg")`, `useIsMobile()`. |
| Motion | `--duration-*`, `--ease-*`, `animate-shimmer/pulse-soft/float/gradient/ping-slow` | Framer presets share the same values. `prefers-reduced-motion` is honoured in CSS and `MotionConfig`. |

## Theming

- **Dark mode**: class strategy (`<html class="dark">`) via `next-themes`, persisted, no flash on load.
- **Accent presets**: `violet` (default), `blue`, `emerald`, `rose`, `amber`, set as `data-accent` on `<html>`.
- **Radius**: `ThemeProvider config={{ radius: 0.5 }}` or `setRadius()` at runtime.
- **White-label**: `config={{ tokens: { "--primary": "#0f766e" } }}` overrides any semantic variable.

```tsx
const { mode, setMode, resolvedMode, accent, setAccent, radius, setRadius, mounted } = useTheme();
```

`<ThemeToggle />` (animated sun/moon) and `<ThemeModeSelect />` (light/dark/system) are ready-made controls.

## Components

| Group | Components |
| --- | --- |
| Actions | `Button` (9 variants × 8 sizes, `loading`, `leftIcon`/`rightIcon`, `asChild`), `Badge`, `Spinner` |
| Forms | `Input` (adornments, sizes, invalid), `PasswordInput`, `SearchInput`, `Textarea`, `Label`, `FormField` (label/description/error with aria wiring), `Checkbox`, `Switch`, `RadioGroup`, `Select`, `OtpInput`, `PasswordStrength` |
| Overlays | `DropdownMenu` (items, checkbox/radio items, sub-menus, shortcuts), `Popover`, `Tooltip`/`SimpleTooltip`, `Dialog` (5 sizes, `DialogIcon`), `Sheet`, `Toaster` + `toast()` |
| Data display | `Card` (5 variants, `interactive`), `StatCard`, `Table` (density, sticky header, `TableSortButton`, `TableEmpty`), `Pagination` + `pageRange()`, `Avatar`/`AvatarGroup`, `Tabs` (pills/underline, animated indicator), `Progress`, `Skeleton`, `Separator`, `Alert`, `EmptyState` |
| Navigation & layout | `SidebarProvider`/`Sidebar` (animated collapse, mobile sheet, Ctrl/⌘+B, tooltips when collapsed), `SidebarMenuButton` (`asChild` for router links), `AppHeader` (start/center/end slots), `PageHeader`, `Breadcrumb` primitives + `BreadcrumbTrail` |
| Charts | `ChartContainer`, `ChartTooltipContent`, `ChartLegendContent`, `AreaChart`, `BarChart`, `LineChart`, `DonutChart`, `Sparkline` |
| Icons | Lucide, `Icon` (size scale), `IconTile` (8 tones), `Logo` |
| Motion | `Reveal`, `Stagger`/`StaggerItem`, `SwitchTransition`, variant presets, `interactions` |

### App shell example

```tsx
<SidebarProvider>
  <Sidebar>
    <SidebarHeader><Logo size="sm" /></SidebarHeader>
    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupLabel>Workspace</SidebarGroupLabel>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton asChild active tooltip="Dashboard">
              <Link href="/"><LayoutDashboard /><span>Dashboard</span></Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarGroup>
    </SidebarContent>
  </Sidebar>
  <SidebarInset>
    <AppHeader start={<SidebarTrigger />} end={<ThemeToggle />} />
    <main className="container-app py-8">…</main>
  </SidebarInset>
</SidebarProvider>
```

## Conventions

- Components are styled only through semantic tokens, so dark mode and accents work without per-component overrides.
- Client components carry `"use client"`. Static ones (`Card`, `Table`, `Badge`, `Button` …) also work in React Server Components.
- Variants use `class-variance-authority`. Each `*Variants` export can be reused for custom elements.
- `components.json` is present for the shadcn CLI. Rewrite the generated `@/…` imports to relative paths, since the package is consumed from source.
