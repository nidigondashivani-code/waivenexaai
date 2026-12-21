"use client";

import * as React from "react";
import * as Recharts from "recharts";
import { cn } from "../lib/utils";

/**
 * Chart primitives (shadcn/ui pattern) on top of Recharts.
 *
 * Series are described by a `ChartConfig`; each key gets a CSS variable `--color-<key>`
 * inside the container, so marks use `fill="var(--color-revenue)"` and follow theme/dark mode.
 */
export type ChartConfig = Record<
  string,
  {
    label?: React.ReactNode;
    icon?: React.ComponentType<{ className?: string }>;
    /** Any CSS color, typically `var(--chart-1)`. */
    color?: string;
  }
>;

const ChartContext = React.createContext<{ config: ChartConfig } | null>(null);

export function useChart() {
  const ctx = React.useContext(ChartContext);
  if (!ctx) throw new Error("useChart must be used within <ChartContainer>");
  return ctx;
}

export interface ChartContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  config: ChartConfig;
  children: React.ReactElement;
}

export function ChartContainer({ config, className, children, style, ...props }: ChartContainerProps) {
  const vars = Object.fromEntries(
    Object.entries(config)
      .filter(([, item]) => item.color)
      .map(([key, item]) => [`--color-${key}`, item.color]),
  ) as React.CSSProperties;

  return (
    <ChartContext.Provider value={{ config }}>
      <div
        className={cn(
          "aspect-video min-w-0 w-full max-w-full [contain:inline-size] text-xs [&_.recharts-legend-wrapper]:max-w-full [&_.recharts-wrapper]:max-w-full",
          "[&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line[stroke='#ccc']]:stroke-border/70",
          "[&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-rectangle.recharts-tooltip-cursor]:fill-muted/60",
          "[&_.recharts-polar-grid_[stroke='#ccc']]:stroke-border [&_.recharts-reference-line_[stroke='#ccc']]:stroke-border",
          "[&_.recharts-dot[stroke='#fff']]:stroke-transparent [&_.recharts-sector]:outline-none [&_.recharts-surface]:outline-none [&_.recharts-layer]:outline-none",
          className,
        )}
        style={{ ...vars, ...style }}
        {...props}
      >
        <Recharts.ResponsiveContainer width="100%" height="100%" minWidth={0}>
          {children}
        </Recharts.ResponsiveContainer>
      </div>
    </ChartContext.Provider>
  );
}

export const ChartTooltip = Recharts.Tooltip;
export const ChartLegend = Recharts.Legend;

interface PayloadItem {
  name?: string | number;
  dataKey?: string | number | ((obj: unknown) => unknown);
  value?: number | string | (number | string)[];
  color?: string;
  fill?: string;
  payload?: Record<string, unknown> & { fill?: string };
}

export interface ChartTooltipContentProps {
  active?: boolean;
  payload?: readonly PayloadItem[];
  label?: React.ReactNode;
  className?: string;
  hideLabel?: boolean;
  hideIndicator?: boolean;
  indicator?: "dot" | "line";
  /** Use this key of the data row (instead of dataKey) to look up config labels. */
  nameKey?: string;
  labelFormatter?: (label: React.ReactNode) => React.ReactNode;
  valueFormatter?: (value: number | string) => React.ReactNode;
}

function configKey(item: PayloadItem, nameKey?: string) {
  if (nameKey && item.payload && typeof item.payload[nameKey] === "string") return item.payload[nameKey] as string;
  if (typeof item.dataKey === "string") return item.dataKey;
  return String(item.name ?? "value");
}

export function ChartTooltipContent({
  active,
  payload,
  label,
  className,
  hideLabel,
  hideIndicator,
  indicator = "dot",
  nameKey,
  labelFormatter,
  valueFormatter = (v) => (typeof v === "number" ? v.toLocaleString() : v),
}: ChartTooltipContentProps) {
  const { config } = useChart();
  if (!active || !payload?.length) return null;
  return (
    <div className={cn("grid min-w-36 max-w-[calc(100vw-3rem)] [overflow-wrap:anywhere] gap-1.5 rounded-lg border border-border bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg", className)}>
      {!hideLabel && label !== undefined && <div className="font-semibold">{labelFormatter ? labelFormatter(label) : label}</div>}
      <div className="grid gap-1">
        {payload.map((item, i) => {
          const key = configKey(item, nameKey);
          const cfg = config[key];
          const color = item.payload?.fill ?? item.color ?? item.fill ?? cfg?.color;
          const raw = Array.isArray(item.value) ? item.value.join(" – ") : item.value;
          return (
            <div key={`${key}-${i}`} className="flex items-center gap-2">
              {!hideIndicator && (
                <span
                  className={cn("shrink-0 rounded-[2px]", indicator === "dot" ? "size-2.5" : "h-3 w-1")}
                  style={{ backgroundColor: color }}
                />
              )}
              <span className="flex-1 text-muted-foreground">{cfg?.label ?? item.name}</span>
              {raw !== undefined && <span className="font-mono font-medium tabular-nums text-foreground">{valueFormatter(raw)}</span>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export interface ChartLegendContentProps {
  payload?: readonly { value?: unknown; dataKey?: unknown; color?: string }[];
  className?: string;
  nameKey?: string;
  verticalAlign?: "top" | "middle" | "bottom";
}

export function ChartLegendContent({ payload, className, verticalAlign = "bottom" }: ChartLegendContentProps) {
  const { config } = useChart();
  if (!payload?.length) return null;
  return (
    <div className={cn("flex max-w-full flex-wrap items-center justify-center gap-x-3 gap-y-1", verticalAlign === "top" ? "pb-3" : "pt-3", className)}>
      {payload.map((item, i) => {
        const key = typeof item.dataKey === "string" ? item.dataKey : String(item.value ?? i);
        const cfg = config[key];
        return (
          <div key={key} className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
            {cfg?.icon ? <cfg.icon className="size-3" /> : <span className="size-2.5 rounded-[2px]" style={{ backgroundColor: item.color }} />}
            {cfg?.label ?? String(item.value ?? key)}
          </div>
        );
      })}
    </div>
  );
}
