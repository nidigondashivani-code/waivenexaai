import * as React from "react";
import { Badge, cn } from "@wavenexa/ui";
import { Check, CircleAlert, Database, Gauge, HardDrive, Server, Timer, X } from "lucide-react";
import { formatNumber } from "@/shared";
import type { DashboardOverview } from "@/features/dashboard/models/types";
import { Meter, percentOf } from "./widget";

const GRADE_COLOR: Record<string, string> = {
  A: "text-success",
  B: "text-success",
  C: "text-warning",
  D: "text-warning",
  F: "text-destructive",
};

/** Ring gauge + the checks still open. */
export function SecurityScore({ data }: { data: NonNullable<DashboardOverview["security"]> }) {
  const r = 42;
  const c = 2 * Math.PI * r;
  const open = data.checks.filter((x) => !x.passed);
  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
      <div className="relative size-32 shrink-0" role="img" aria-label={`Security score ${data.score} out of 100, grade ${data.grade}`}>
        <svg viewBox="0 0 100 100" className="size-full -rotate-90">
          <circle cx="50" cy="50" r={r} fill="none" strokeWidth="9" className="stroke-muted" />
          <circle
            cx="50"
            cy="50"
            r={r}
            fill="none"
            strokeWidth="9"
            strokeLinecap="round"
            stroke="currentColor"
            className={cn("transition-[stroke-dashoffset] duration-1000 ease-out", GRADE_COLOR[data.grade])}
            strokeDasharray={c}
            strokeDashoffset={c * (1 - data.score / 100)}
          />
        </svg>
        <div className="absolute inset-0 grid place-content-center text-center">
          <span className="text-3xl font-extrabold tabular-nums tracking-tight">{data.score}</span>
          <span className="text-2xs font-semibold uppercase tracking-wide text-muted-foreground">Grade {data.grade}</span>
        </div>
      </div>
      <div className="grid w-full min-w-0 gap-2">
        <p className="text-xs text-muted-foreground">
          2FA adoption: <span className="font-semibold text-foreground">{data.mfaAdoption.enabled}</span> of {data.mfaAdoption.total} active members
        </p>
        {open.length === 0 ? (
          <p className="flex items-center gap-2 text-sm font-medium text-success-700">
            <Check className="size-4" aria-hidden /> Every recommended policy is in place.
          </p>
        ) : (
          <ul className="grid gap-1.5" aria-label="Recommendations">
            {open.slice(0, 4).map((x) => (
              <li key={x.key} className="flex items-start gap-2 text-sm">
                <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
                <span className="min-w-0 flex-1">{x.label}</span>
                <span className="shrink-0 font-mono text-2xs text-muted-foreground">+{x.weight - x.earned}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** Metered usage this month vs the plan's limits. Zero is shown as zero. */
export function UsageMeters({ data }: { data: NonNullable<DashboardOverview["usage"]> }) {
  const period = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${data.periodStart}T00:00:00Z`));
  const rows = [
    { label: "AI credits", used: data.aiCredits, limit: data.limits.aiCredits, unit: "credits" },
    { label: "Voice minutes", used: data.voiceMinutes, limit: data.limits.voiceMinutes, unit: "min" },
    { label: "WhatsApp messages", used: data.whatsappMessages, limit: data.limits.whatsappMessages, unit: "messages" },
    { label: "API calls", used: data.apiCalls, limit: data.limits.apiCalls, unit: "calls" },
  ];
  return (
    <div className="grid gap-4">
      <p className="text-xs text-muted-foreground">Billing period: {period}</p>
      {rows.map((r) => {
        const pct = percentOf(r.used, r.limit);
        return (
          <div key={r.label} className="grid gap-1.5">
            <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0.5 text-sm">
              <span className="font-medium">{r.label}</span>
              <span className="tabular-nums text-muted-foreground [overflow-wrap:anywhere]">
                <span className="font-semibold text-foreground">{formatNumber(r.used)}</span>
                {r.limit === null ? " · Unlimited" : ` / ${formatNumber(r.limit)} ${r.unit}`}
              </span>
            </div>
            {pct !== null && <Meter value={pct} label={r.label} />}
          </div>
        );
      })}
    </div>
  );
}

function formatUptime(seconds: number) {
  const d = Math.floor(seconds / 86_400);
  const h = Math.floor((seconds % 86_400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

/** API health as seen by the server that answered this request. */
export function SystemHealth({ data }: { data: NonNullable<DashboardOverview["system"]> }) {
  const status = (ok: boolean | null, label: string) => (
    <Badge variant={ok === null ? "secondary" : ok ? "success" : "destructive"} dot size="sm">
      {label}
    </Badge>
  );
  const redis = data.redis === "up" ? status(true, "Connected") : data.redis === "down" ? status(false, "Unreachable") : status(null, "In-memory");
  const rows: { icon: React.ReactNode; label: string; value: React.ReactNode }[] = [
    {
      icon: <Database />,
      label: "Database",
      value: (
        <span className="flex items-center gap-2">
          {data.database.latencyMs !== null && <span className="font-mono text-2xs text-muted-foreground">{data.database.latencyMs} ms</span>}
          {status(data.database.status === "up", data.database.status === "up" ? "Operational" : "Down")}
        </span>
      ),
    },
    { icon: <HardDrive />, label: "Cache (Redis)", value: redis },
    { icon: <Timer />, label: "Uptime", value: <span className="font-mono text-xs">{formatUptime(data.uptimeSeconds)}</span> },
    { icon: <Server />, label: "API version", value: <span className="font-mono text-xs">v{data.version}</span> },
    { icon: <Gauge />, label: "Runtime", value: <span className="font-mono text-xs">Node {data.nodeVersion.replace(/^v/, "")}</span> },
  ];
  const healthy = data.database.status === "up" && data.redis !== "down";
  return (
    <div className="grid gap-3">
      <p className={cn("flex items-center gap-2 text-sm font-semibold", healthy ? "text-success-700" : "text-warning-700")}>
        {healthy ? <Check className="size-4" aria-hidden /> : <X className="size-4" aria-hidden />}
        {healthy ? "All systems operational" : "Degraded performance"}
      </p>
      <dl className="grid gap-2.5">
        {rows.map((r) => (
          <div key={r.label} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
            <dt className="flex shrink-0 items-center gap-2 text-muted-foreground [&_svg]:size-4">
              {r.icon}
              {r.label}
            </dt>
            <dd>{r.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
