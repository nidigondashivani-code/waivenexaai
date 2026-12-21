import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { Badge, Button, Card, Skeleton, cn } from "@wavenexa/ui";
import { ArrowRight, CheckCircle2, CircleAlert } from "lucide-react";
import { routes } from "@/config/routes";
import { ErrorState } from "@/shared";
import { useSecurityScore } from "@/features/foundation/security/services/api";
import type { SecurityScoreFactor } from "@/features/foundation/security/models/types";

/** Where each factor is fixed. */
const FIX_TARGET: Record<string, { tab?: string; href?: string; label: string }> = {
  require_2fa: { tab: "authentication", label: "Require 2FA" },
  mfa_adoption: { href: routes.users, label: "View members" },
  password_policy: { tab: "authentication", label: "Edit policy" },
  session_timeout: { tab: "authentication", label: "Set timeout" },
  ip_allowlist: { tab: "ip-rules", label: "Add allowlist" },
  sso: { tab: "sso", label: "Set up SSO" },
  stale_api_keys: { href: routes.apiKeys, label: "Review keys" },
};

const tone = (score: number) => (score >= 80 ? "text-success" : score >= 50 ? "text-warning-600" : "text-destructive");
const verdict = (score: number) => (score >= 80 ? "Strong" : score >= 50 ? "Fair" : "Needs attention");

/** Circular 0–100 gauge. */
export function SecurityScoreRing({ score, size = 148 }: { score: number; size?: number }) {
  const r = 52;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - Math.max(0, Math.min(100, score)) / 100);
  return (
    <div className="relative grid place-items-center" style={{ width: size, height: size }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label="Security score">
      <svg viewBox="0 0 120 120" width={size} height={size} className="-rotate-90">
        <circle cx="60" cy="60" r={r} fill="none" strokeWidth="10" className="stroke-muted" />
        <circle
          cx="60"
          cy="60"
          r={r}
          fill="none"
          strokeWidth="10"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
          className={cn("stroke-current transition-[stroke-dashoffset] duration-700", tone(score))}
        />
      </svg>
      <div className="absolute grid place-items-center text-center">
        <span className="text-4xl font-extrabold tracking-tight tabular-nums">{score}</span>
        <span className="text-xs font-semibold text-muted-foreground">of 100</span>
      </div>
    </div>
  );
}

function FactorRow({ factor, onTab }: { factor: SecurityScoreFactor; onTab: (tab: string) => void }) {
  const fix = FIX_TARGET[factor.key];
  return (
    <li className="flex items-start gap-3 py-3.5">
      {factor.passed ? (
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" aria-label="Passed" />
      ) : (
        <CircleAlert className="mt-0.5 size-5 shrink-0 text-warning-600" aria-label="Not passed" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold">{factor.label}</span>
          <Badge variant="secondary" size="sm">
            {factor.weight} pts
          </Badge>
        </div>
        <p className="text-sm text-muted-foreground">{factor.hint}</p>
      </div>
      {!factor.passed && fix && (
        fix.href ? (
          <Button asChild size="sm" variant="ghost" rightIcon={<ArrowRight />}>
            <Link href={fix.href}>{fix.label}</Link>
          </Button>
        ) : (
          <Button size="sm" variant="ghost" rightIcon={<ArrowRight />} onClick={() => onTab(fix.tab!)}>
            {fix.label}
          </Button>
        )
      )}
    </li>
  );
}

export function OverviewTab({ onTab }: { onTab: (tab: string) => void }) {
  const { data, isLoading, error, refetch } = useSecurityScore();
  if (isLoading) {
    return (
      <div className="grid gap-6 grid-cols-1 @4xl/workspace:grid-cols-[18rem_minmax(0,1fr)]">
        <Skeleton className="h-64 rounded-2xl" />
        <Skeleton className="h-96 rounded-2xl" />
      </div>
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;
  const passed = data.factors.filter((f) => f.passed).length;
  return (
    <div className="grid items-start gap-6 grid-cols-1 @4xl/workspace:grid-cols-[18rem_minmax(0,1fr)]">
      <Card className="items-center gap-3 text-center">
        <SecurityScoreRing score={data.score} />
        <p className={cn("text-lg font-bold", tone(data.score))}>{verdict(data.score)}</p>
        <p className="text-sm text-muted-foreground">
          {passed} of {data.factors.length} checks passed. Fix the open items to raise your score.
        </p>
      </Card>
      <Card>
        <h2 className="font-bold">Security checklist</h2>
        <ul className="divide-y divide-border">
          {data.factors.map((f) => (
            <FactorRow key={f.key} factor={f} onTab={onTab} />
          ))}
        </ul>
      </Card>
    </div>
  );
}
