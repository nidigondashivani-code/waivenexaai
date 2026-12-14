"use client";

import { LineChart, type ChartConfig } from "@wavenexa/ui-components/charts";

/** Recharts line of customer sentiment per turn. Loaded with `next/dynamic` by the conversation page. */

const SENTIMENT_CONFIG: ChartConfig = { score: { label: "Sentiment", color: "var(--chart-1)" } };

export function SentimentChart({ timeline }: { timeline: { at: string; score: number }[] }) {
  return <LineChart data={timeline} config={SENTIMENT_CONFIG} index="at" className="h-44 w-full" valueFormatter={(v) => Number(v).toFixed(2)} yTickFormatter={(v) => v.toFixed(1)} />;
}
