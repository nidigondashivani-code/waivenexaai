/**
 * Charts — separate entry point so apps that don't chart don't bundle Recharts.
 *   import { AreaChart, Sparkline, type ChartConfig } from "@wavenexa/ui-components/charts";
 */
export {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  ChartLegend,
  ChartLegendContent,
  useChart,
  type ChartConfig,
  type ChartContainerProps,
  type ChartTooltipContentProps,
  type ChartLegendContentProps,
} from "./chart";
export { AreaChart, BarChart, LineChart, DonutChart, Sparkline } from "./presets";
export * as Recharts from "recharts";
