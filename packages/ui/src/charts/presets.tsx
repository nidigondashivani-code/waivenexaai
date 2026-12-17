"use client";

import * as React from "react";
import {
  Area,
  AreaChart as RAreaChart,
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart as RLineChart,
  Pie,
  PieChart,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "../lib/utils";
import { ChartContainer, ChartLegend, ChartLegendContent, ChartTooltip, ChartTooltipContent, type ChartConfig } from "./chart";

type Row = Record<string, string | number>;

interface CartesianPresetProps {
  data: Row[];
  config: ChartConfig;
  /** Key of the category / x-axis field. */
  index: string;
  className?: string;
  showGrid?: boolean;
  showLegend?: boolean;
  showYAxis?: boolean;
  valueFormatter?: (value: number | string) => React.ReactNode;
  yTickFormatter?: (value: number) => string;
}

const axisProps = { tickLine: false, axisLine: false, tickMargin: 10 } as const;

/** Smooth gradient-filled area chart; one area per config key. */
export function AreaChart({ data, config, index, className, showGrid = true, showLegend, showYAxis = true, valueFormatter, yTickFormatter, stacked }: CartesianPresetProps & { stacked?: boolean }) {
  const keys = Object.keys(config);
  const uid = React.useId().replace(/:/g, "");
  return (
    <ChartContainer config={config} className={className}>
      <RAreaChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        <defs>
          {keys.map((key) => (
            <linearGradient key={key} id={`fill-${uid}-${key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="5%" stopColor={`var(--color-${key})`} stopOpacity={0.32} />
              <stop offset="95%" stopColor={`var(--color-${key})`} stopOpacity={0.02} />
            </linearGradient>
          ))}
        </defs>
        {showGrid && <CartesianGrid vertical={false} strokeDasharray="3 3" />}
        <XAxis dataKey={index} {...axisProps} minTickGap={24} />
        {showYAxis && <YAxis {...axisProps} width="auto" tickFormatter={yTickFormatter} />}
        <ChartTooltip cursor={{ strokeDasharray: "4 4" }} content={<ChartTooltipContent valueFormatter={valueFormatter} />} />
        {showLegend && <ChartLegend content={<ChartLegendContent />} />}
        {keys.map((key) => (
          <Area
            key={key}
            dataKey={key}
            type="monotone"
            stroke={`var(--color-${key})`}
            strokeWidth={2}
            fill={`url(#fill-${uid}-${key})`}
            stackId={stacked ? "stack" : undefined}
            activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }}
          />
        ))}
      </RAreaChart>
    </ChartContainer>
  );
}

/** Rounded bar chart; grouped by default, stacked optionally. */
export function BarChart({
  data,
  config,
  index,
  className,
  showGrid = true,
  showLegend,
  showYAxis = true,
  valueFormatter,
  yTickFormatter,
  stacked,
  layout = "horizontal",
}: CartesianPresetProps & { stacked?: boolean; layout?: "horizontal" | "vertical" }) {
  const keys = Object.keys(config);
  const vertical = layout === "vertical";
  return (
    <ChartContainer config={config} className={className}>
      <RBarChart data={data} layout={vertical ? "vertical" : "horizontal"} margin={{ left: 0, right: 8, top: 8 }} barGap={4}>
        {showGrid && <CartesianGrid vertical={vertical} horizontal={!vertical} strokeDasharray="3 3" />}
        {vertical ? (
          <>
            <XAxis type="number" {...axisProps} tickFormatter={yTickFormatter} />
            <YAxis type="category" dataKey={index} {...axisProps} width="auto" />
          </>
        ) : (
          <>
            <XAxis dataKey={index} {...axisProps} />
            {showYAxis && <YAxis {...axisProps} width="auto" tickFormatter={yTickFormatter} />}
          </>
        )}
        <ChartTooltip cursor content={<ChartTooltipContent valueFormatter={valueFormatter} />} />
        {showLegend && <ChartLegend content={<ChartLegendContent />} />}
        {keys.map((key, i) => (
          <Bar
            key={key}
            dataKey={key}
            fill={`var(--color-${key})`}
            stackId={stacked ? "stack" : undefined}
            radius={stacked ? (i === keys.length - 1 ? (vertical ? [0, 6, 6, 0] : [6, 6, 0, 0]) : 0) : 6}
            maxBarSize={36}
          />
        ))}
      </RBarChart>
    </ChartContainer>
  );
}

/** Simple line chart; one line per config key. */
export function LineChart({ data, config, index, className, showGrid = true, showLegend, showYAxis = true, valueFormatter, yTickFormatter }: CartesianPresetProps) {
  const keys = Object.keys(config);
  return (
    <ChartContainer config={config} className={className}>
      <RLineChart data={data} margin={{ left: 0, right: 8, top: 8 }}>
        {showGrid && <CartesianGrid vertical={false} strokeDasharray="3 3" />}
        <XAxis dataKey={index} {...axisProps} minTickGap={24} />
        {showYAxis && <YAxis {...axisProps} width="auto" tickFormatter={yTickFormatter} />}
        <ChartTooltip cursor={{ strokeDasharray: "4 4" }} content={<ChartTooltipContent indicator="line" valueFormatter={valueFormatter} />} />
        {showLegend && <ChartLegend content={<ChartLegendContent />} />}
        {keys.map((key) => (
          <Line key={key} dataKey={key} type="monotone" stroke={`var(--color-${key})`} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--card)" }} />
        ))}
      </RLineChart>
    </ChartContainer>
  );
}

/** Donut chart. `data` rows need a name field (`nameKey`) and a value field (`valueKey`); colors come from config[name].color. */
export function DonutChart({
  data,
  config,
  nameKey,
  valueKey,
  className,
  centerLabel,
  centerValue,
  valueFormatter,
}: {
  data: Row[];
  config: ChartConfig;
  nameKey: string;
  valueKey: string;
  className?: string;
  centerLabel?: React.ReactNode;
  centerValue?: React.ReactNode;
  valueFormatter?: (value: number | string) => React.ReactNode;
}) {
  return (
    <div className={cn("relative aspect-square w-full", className)}>
      <ChartContainer config={config} className="aspect-auto size-full">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent hideLabel nameKey={nameKey} valueFormatter={valueFormatter} />} />
          <Pie data={data} dataKey={valueKey} nameKey={nameKey} innerRadius="62%" outerRadius="92%" paddingAngle={2} cornerRadius={4} strokeWidth={0}>
            {data.map((row) => {
              const name = String(row[nameKey]);
              return <Cell key={name} fill={config[name]?.color ?? `var(--color-${name})`} />;
            })}
          </Pie>
        </PieChart>
      </ChartContainer>
      {(centerLabel || centerValue) && (
        <div className="pointer-events-none absolute inset-0 grid place-content-center text-center">
          {centerValue && <span className="text-2xl font-extrabold tracking-tight tabular-nums">{centerValue}</span>}
          {centerLabel && <span className="text-xs text-muted-foreground">{centerLabel}</span>}
        </div>
      )}
    </div>
  );
}

/** Tiny axis-less trend line for stat cards and table cells. */
export function Sparkline({
  data,
  color = "var(--chart-1)",
  className,
  variant = "area",
}: {
  data: number[];
  color?: string;
  className?: string;
  variant?: "area" | "line";
}) {
  const rows = data.map((value, i) => ({ i, value }));
  const uid = React.useId().replace(/:/g, "");
  return (
    <ChartContainer config={{ value: { color } }} className={cn("aspect-auto h-full w-full", className)}>
      <RAreaChart data={rows} margin={{ top: 2, bottom: 2, left: 0, right: 0 }}>
        <defs>
          <linearGradient id={`spark-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-value)" stopOpacity={0.3} />
            <stop offset="100%" stopColor="var(--color-value)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          dataKey="value"
          type="monotone"
          stroke="var(--color-value)"
          strokeWidth={1.75}
          fill={variant === "area" ? `url(#spark-${uid})` : "transparent"}
          isAnimationActive={false}
          dot={false}
        />
      </RAreaChart>
    </ChartContainer>
  );
}
