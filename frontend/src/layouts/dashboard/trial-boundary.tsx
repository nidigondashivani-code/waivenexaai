import { PriceNote, useCurrency } from "@/currency";
import { isMockData } from "@/config/runtime";
import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { m, useReducedMotion } from "framer-motion";
import { Clock3, LockKeyhole } from "lucide-react";
import { Button, toast } from "@wavenexa/ui";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { usePathname } from "@/shared/controllers/router";
import { routes } from "@/config/routes";
import { usePlans } from "@/features/foundation/billing/services/api";
import { PricingAdmin } from "./pricing-admin";
import { TrialAdmin } from "./trial-admin";

type Trial = {
  status: string;
  start: string;
  end: string;
  calls: number;
  agents: number;
  used: number;
  limit: number;
  requestedPlan: string | null;
};
type Info = { admin: boolean; serverTime: number; subscription: Trial | null };

function Upgrade({ trial }: { trial: Trial }) {
  const { api, organizationId } = useOrg();
  const client = useQueryClient();
  const display = useCurrency();
  const plans = usePlans();
  const send = useMutation({
    mutationFn: (plan: string) => api.post("/trial/request", { plan }),
    onSuccess: () => client.invalidateQueries({ queryKey: [organizationId, "trial"] }),
    onError: () => toast.error("Could not request this plan. Please try again."),
  });
  return (
    <div className="mt-4 border-t pt-4">
      <p>Choose a plan to request approval. No payment is taken here.</p><PriceNote />
      {plans.isPending && <p>Loading plans...</p>}
      {plans.isError && <button onClick={() => void plans.refetch()}>Retry loading plans</button>}
      <div className="mt-3 flex flex-wrap gap-3">
        {plans.data?.plans.filter(p => p.id !== "free").map(p => (
          <Button key={p.id} className="h-auto max-w-full whitespace-normal break-words" variant="outline" disabled={send.isPending || trial.requestedPlan === p.id}
            onClick={() => send.mutate(p.id)}>
            {p.name} &middot; {p.monthlyPrice ? display.price(p.id,"monthly",p.monthlyPrice/100,plans.data.currency) + "/month" : "Custom"}
            {trial.requestedPlan === p.id && " (Requested)"}
          </Button>
        ))}
      </div>
    </div>
  );
}

const available = new Set<string>([routes.account, routes.billing, routes.security, routes.notifications]);

export function TrialBoundary({ children }: { children: ReactNode }) {
  const { organizationId, api, permissions, role } = useOrg();
  const path = usePathname();
  const reduced = useReducedMotion();
  const [open, setOpen] = useState(false);
  const [tick, setTick] = useState(() => performance.now());
  const info = useQuery({
    queryKey: [organizationId, "trial"],
    queryFn: async () => ({ ...await api.get<Info>("/trial"), received: performance.now() }),
    enabled: !isMockData, refetchInterval: 30000, retry: 1, refetchOnWindowFocus: "always",
  });
  const trial = info.data?.subscription;
  useEffect(() => {
    if (trial?.status !== "TRIAL_ACTIVE") return;
    const timer = setInterval(() => setTick(performance.now()), 1000);
    return () => clearInterval(timer);
  }, [trial?.status]);
  if (!isMockData && !info.data && !available.has(path)) {
    return info.isError
      ? <div role="alert">Unable to check subscription. <Button onClick={() => void info.refetch()}>Try again</Button></div>
      : <p role="status">Checking subscription?</p>;
  }
  if (info.data?.admin) return <>{path === routes.dashboard && <><PricingAdmin/><TrialAdmin /></>}{children}</>;
  if (!trial || trial.status === "ACTIVE") return <>{children}</>;
  const start = Date.parse(trial.start);
  const end = Date.parse(trial.end);
  const now = info.data!.serverTime + Math.max(0, tick - info.data!.received);
  const remaining = Math.max(0, end - now);
  const minutes = Math.ceil(remaining / 60000);
  const active = trial.status === "TRIAL_ACTIVE" && remaining > 0;
  const expired = trial.status === "TRIAL_EXPIRED" || (trial.status === "TRIAL_ACTIVE" && !active);
  const detail = path === routes.dashboard || path === routes.billing;
  const canUpgrade = ["OWNER", "ADMIN"].includes(role) && permissions.has("billing:manage");
  const date = (value: number) => new Date(value).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
  return (
    <>
      <section aria-label="Subscription status" className={`mb-5 rounded-2xl border bg-gradient-to-r to-white p-5 text-sm shadow-sm ${!active
        ? "border-red-200 from-red-50" : minutes <= 1440 ? "border-amber-300 from-amber-50" : "border-blue-200 from-sky-50"}`}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {active ? (
            <div className="flex flex-wrap items-center gap-3">
              <span className="flex items-center gap-2 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-white"><Clock3 size={15} />Free Trial</span>
              <strong className="tabular-nums">Active ? {Math.floor(minutes / 60)}h {minutes % 60}m remaining</strong>
            </div>
          ) : (
            <div>
              <LockKeyhole className="mb-3 text-primary" />
              <h2 className="text-xl font-bold text-primary">{expired ? "Your free trial has ended." : "Subscription " + trial.status.toLowerCase()}</h2>
              <p className="mt-1">{trial.status === "SUSPENDED" ? "Contact your administrator for assistance." : "Upgrade your plan to continue using GAVOX AI."}</p>
            </div>
          )}
          {canUpgrade && trial.status !== "SUSPENDED" && (
            <Button aria-expanded={open} onClick={() => setOpen(v => !v)}>{open ? "Close plans" : "Upgrade Plan"}</Button>
          )}
          {!canUpgrade && !active && <p>Ask your organization administrator to manage the subscription.</p>}
        </div>
        {detail && (active || expired) && (
          <>
            <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs">
              <span>Started {date(start)}</span>
              <span>{trial.calls} of 5 simulated calls</span>
              <span>{trial.agents} of 5 AI agents</span>
              <span>{trial.used} of {trial.limit} operations used</span>
              <span>{active ? "Ends" : "Ended"} {date(end)}</span>
            </div>
            <div className="mt-3 h-2 overflow-hidden rounded-full bg-blue-100" role="progressbar" aria-label="Trial elapsed"
              aria-valuenow={Math.round(100 * Math.min(1, Math.max(0, (now - start) / (end - start))))}>
              <m.div className="h-full origin-left bg-gradient-to-r from-primary to-cyan-500" initial={false}
                animate={{ scaleX: Math.min(1, Math.max(0, (now - start) / (end - start))) }}
                transition={{ duration: reduced ? 0 : 0.4 }} />
            </div>
          </>
        )}
        {open && canUpgrade && <Upgrade trial={trial} />}
      </section>
      {(active || available.has(path)) && children}
    </>
  );
}
