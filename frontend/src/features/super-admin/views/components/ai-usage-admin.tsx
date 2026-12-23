import { Alert, Card } from "@wavenexa/ui";
import { formatNumber } from "@/shared";
import type { AdminDashboardResponse } from "@/features/super-admin/services/api";

const FEATURE_LABELS: Record<string, string> = {
  ai_chat: "AI Chat",
  voice_generation: "Voice Generation",
  voice_call: "Voice Calls",
  voice_cloning: "Voice Cloning",
  knowledge_search: "Knowledge Search",
  agent_test: "Agent Testing",
};
const featureLabel = (key: string) => FEATURE_LABELS[key] ?? key.replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="min-w-0 bg-white p-4 sm:p-5">
      <p className="text-xs font-medium text-slate-500">{label}</p>
      <p className="mt-1.5 text-xl font-extrabold tracking-tight text-slate-900 tabular-nums [overflow-wrap:anywhere] sm:text-2xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}

/** Platform-wide AI usage: credits, requests, calls and agents, with a breakdown by feature and organization. */
export function AiUsageAdmin({ stats, analytics }: Pick<AdminDashboardResponse, "stats" | "analytics">) {
  const ai = analytics.ai;
  const credits = ai?.creditsConsumed ?? stats.aiCreditsConsumed;
  const requests = ai?.requests ?? stats.aiRequestsProcessed;
  const month = new Date(ai?.periodStart ?? Date.now()).toLocaleString("en-IN", { month: "long", year: "numeric", timeZone: "UTC" });
  const used = ai && ai.creditsAllocated > 0 ? Math.round(((ai.creditsAllocated - ai.creditsRemaining) / ai.creditsAllocated) * 100) : null;

  return (
    <div className="grid gap-5">
      <div className="grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-4">
        <Stat label="AI Credits Consumed" value={formatNumber(credits)} hint={month} />
        <Stat label="AI Requests Processed" value={formatNumber(requests)} hint={month} />
        <Stat
          label="Credits Remaining"
          value={ai ? formatNumber(ai.creditsRemaining) : "—"}
          hint={ai ? `of ${formatNumber(ai.creditsAllocated)} allocated${used === null ? "" : ` · ${used}% used`}` : undefined}
        />
        <Stat label="AI Calls" value={formatNumber(analytics.voice.totalCalls)} hint={ai ? `${formatNumber(ai.callsThisMonth)} this month` : "All time"} />
        <Stat label="Voice Minutes" value={formatNumber(analytics.voice.totalMinutes)} hint={ai ? `${formatNumber(ai.callMinutesThisMonth)} this month` : "All time"} />
        <Stat label="Total Voice Agents" value={formatNumber(analytics.voice.totalAgents)} />
        <Stat label="Active Voice Agents" value={formatNumber(analytics.voice.activeAgents)} hint="Published" />
        <Stat label="Credits Consumed (all time)" value={ai ? formatNumber(ai.creditsConsumedAllTime) : "—"} hint={ai ? `${formatNumber(ai.requestsAllTime)} requests` : undefined} />
      </div>

      {!ai && <Alert title="Detailed usage is not available yet">The breakdown by feature and organization appears once the API is updated.</Alert>}

      {ai && (
        <div className="grid gap-5 @4xl/workspace:grid-cols-2">
          <Card className="overflow-x-auto bg-white p-5">
            <h2 className="text-base font-bold">Usage by feature</h2>
            <p className="text-sm text-slate-500">{month}</p>
            {ai.byFeature.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No AI usage has been recorded this month.</p>
            ) : (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="pb-2 font-medium">Feature</th>
                    <th className="pb-2 text-right font-medium">Requests</th>
                    <th className="pb-2 text-right font-medium">Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {ai.byFeature.map((f) => (
                    <tr key={f.feature} className="border-t">
                      <td className="py-2">{featureLabel(f.feature)}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumber(f.requests)}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">{formatNumber(f.credits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>

          <Card className="overflow-x-auto bg-white p-5">
            <h2 className="text-base font-bold">Top organizations</h2>
            <p className="text-sm text-slate-500">By credits consumed, {month}</p>
            {ai.topOrganizations.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">No organization has used AI credits this month.</p>
            ) : (
              <table className="mt-4 w-full text-left text-sm">
                <thead className="text-xs text-slate-500">
                  <tr>
                    <th className="pb-2 font-medium">Organization</th>
                    <th className="pb-2 text-right font-medium">Requests</th>
                    <th className="pb-2 text-right font-medium">Credits</th>
                  </tr>
                </thead>
                <tbody>
                  {ai.topOrganizations.map((o) => (
                    <tr key={o.organizationId} className="border-t">
                      <td className="py-2">{o.name}</td>
                      <td className="py-2 text-right tabular-nums">{formatNumber(o.requests)}</td>
                      <td className="py-2 text-right font-semibold tabular-nums">{formatNumber(o.credits)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
