"use client";

import * as React from "react";
import { AreaChart, BarChart, type ChartConfig } from "@wavenexa/ui-components/charts";
import { formatNumber } from "../../shared";
import type { DailyPoint, DashboardOverview } from "../types";

const dayFmt = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" });

const API_CONFIG: ChartConfig = {
  count: { label: "Requests", color: "var(--chart-1)" },
  errors: { label: "Errors", color: "var(--chart-4)" },
};

/** 14-day API requests (and errors) across every organization API key. */
export function ApiUsageChart({ data }: { data: DailyPoint[] }) {
  const rows = React.useMemo(() => data.map((d) => ({ day: dayFmt.format(new Date(`${d.date}T00:00:00Z`)), count: d.count, errors: d.errors })), [data]);
  const total = data.reduce((t, d) => t + d.count, 0);
  if (total === 0) {
    return (
      <div className="grid h-48 place-items-center rounded-xl border border-dashed border-border text-center text-sm text-muted-foreground">
        <p>
          No API requests in the last 14 days.
          <br />
          Create an API key to start integrating.
        </p>
      </div>
    );
  }
  return (
    <>
      <AreaChart data={rows} config={API_CONFIG} index="day" className="h-52 w-full" showLegend valueFormatter={(v) => formatNumber(Number(v))} yTickFormatter={(v) => formatNumber(v)} />
      <table className="sr-only">
        <caption>API requests per day</caption>
        <thead>
          <tr>
            <th>Day</th>
            <th>Requests</th>
            <th>Errors</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.day}>
              <td>{r.day}</td>
              <td>{r.count}</td>
              <td>{r.errors}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

const STATUS_LABELS = { SUCCEEDED: "Succeeded", FAILED: "Failed", RETRYING: "Retrying", PENDING: "Pending" } as const;
const WEBHOOK_CONFIG: ChartConfig = { count: { label: "Deliveries", color: "var(--chart-1)" } };

/** Webhook deliveries in the last 7 days, by status. */
export function WebhookChart({ data }: { data: NonNullable<DashboardOverview["webhooks"]> }) {
  const rows = (Object.keys(STATUS_LABELS) as (keyof typeof STATUS_LABELS)[]).map((s) => ({ status: STATUS_LABELS[s], count: data.last7Days[s] }));
  if (data.last7Days.total === 0) {
    return (
      <div className="grid h-48 place-items-center rounded-xl border border-dashed border-border px-4 text-center text-sm text-muted-foreground">
        {data.endpoints ? "No deliveries in the last 7 days." : "No webhook endpoints yet."}
      </div>
    );
  }
  return (
    <BarChart data={rows} config={WEBHOOK_CONFIG} index="status" className="h-48 w-full" valueFormatter={(v) => formatNumber(Number(v))} yTickFormatter={(v) => formatNumber(v)} />
  );
}
