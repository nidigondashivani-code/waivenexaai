import * as React from "react";
import { Alert, Badge, Button, Card, Switch, cn } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, CheckCircle2, KeyRound, PlugZap, RefreshCw, Settings2, Star, Trash2 } from "lucide-react";
import { TimeAgo, formatNumber, useConfirm } from "@/shared";
import {
  HealthBadge,
  ProviderMark,
  ProviderStatusBadge,
  formatCurrency,
  formatLatency,
  formatPercent,
  type ConnectionTestResult,
  type ProviderCapability,
  type ProviderCatalogEntry,
  type VoiceProviderConfig,
} from "@/features/voice-platform/shared";
import { useProviderMutations } from "@/features/voice-platform/providers/manager/services/api";

export const CAPABILITY_LABELS: Record<ProviderCapability, string> = {
  tts: "Text to speech",
  streaming: "Streaming",
  stt: "Speech to text",
  cloning: "Voice cloning",
  voice_library: "Voice library",
  voice_changer: "Voice changer",
  ssml_breaks: "SSML pauses",
};

export function CapabilityChips({ capabilities, className }: { capabilities: ProviderCapability[]; className?: string }) {
  return (
    <ul className={cn("flex flex-wrap gap-1.5", className)} aria-label="Capabilities">
      {capabilities.map((c) => (
        <li key={c} className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-2xs font-medium text-muted-foreground">
          {CAPABILITY_LABELS[c]}
        </li>
      ))}
    </ul>
  );
}

function Metric({ label, value, hint }: { label: string; value: React.ReactNode; hint?: React.ReactNode }) {
  return (
    <div className="min-w-0 rounded-xl border border-border bg-muted/30 px-3 py-2.5">
      <dt className="truncate text-2xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 truncate text-base font-bold tabular-nums">{value}</dd>
      {hint && <dd className="truncate text-2xs text-muted-foreground">{hint}</dd>}
    </div>
  );
}

function TestResult({ result, onDismiss }: { result: ConnectionTestResult; onDismiss: () => void }) {
  const account = result.account;
  return (
    <Alert
      variant={result.ok ? "success" : "destructive"}
      title={result.ok ? "Connection OK" : "Connection failed"}
      action={
        <Button size="xs" variant="ghost" onClick={onDismiss}>
          Dismiss
        </Button>
      }
    >
      <span className="block">{result.message}</span>
      <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span>Latency {formatLatency(result.latencyMs)}</span>
        {account?.tier && <span>Plan: {account.tier}</span>}
        {account?.characterLimit != null && (
          <span>
            Quota {formatNumber(account.charactersUsed ?? 0)} / {formatNumber(account.characterLimit)} characters
          </span>
        )}
      </span>
    </Alert>
  );
}

/** A registered provider: status, health, usage and every management action. */
export function ProviderCard({
  provider,
  catalog,
  canManage,
  onApiKey,
  onConfigure,
  index = 0,
}: {
  provider: VoiceProviderConfig;
  catalog?: ProviderCatalogEntry;
  canManage: boolean;
  onApiKey: () => void;
  onConfigure: () => void;
  index?: number;
}) {
  const reduce = useReducedMotion();
  const m = useProviderMutations();
  const confirm = useConfirm();
  const [result, setResult] = React.useState<ConnectionTestResult | null>(null);
  const p = provider;
  const live = p.mode === "live" && p.enabled && p.status === "CONNECTED";
  const modelName = catalog?.models.find((x) => x.id === p.model)?.name ?? p.model;
  const quota = p.health.quota;

  return (
    <motion.div initial={reduce ? false : { opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.3, delay: index * 0.05 }}>
      <Card className={cn("gap-5 transition-shadow duration-200 hover:shadow-lg", !p.enabled && "opacity-80")}>
        <div className="flex flex-wrap items-start gap-4">
          <ProviderMark providerKey={p.key} size="lg" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-lg font-bold tracking-tight">{p.name}</h3>
              <ProviderStatusBadge status={p.status} />
              {p.isDefault && (
                <Badge variant="soft" size="sm" className="gap-1">
                  <Star className="fill-current" aria-hidden /> Default
                </Badge>
              )}
              <Badge variant={live ? "success" : "outline"} size="sm">
                {live ? "Live" : "Demo"}
              </Badge>
            </div>
            <p className="mt-1 text-sm text-muted-foreground">{p.description}</p>
          </div>
          {canManage && (
            <label className="flex shrink-0 items-center gap-2 text-sm font-medium">
              <span className="text-muted-foreground">{p.enabled ? "Enabled" : "Disabled"}</span>
              <Switch
                checked={p.enabled}
                disabled={m.setEnabled.isPending}
                onCheckedChange={(enabled) => m.setEnabled.mutate({ provider: p, enabled })}
                aria-label={`${p.enabled ? "Disable" : "Enable"} ${p.name}`}
              />
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground">Health</span>
            <HealthBadge status={p.health.status} />
            {p.health.latencyMs != null && <span className="tabular-nums text-muted-foreground">{formatLatency(p.health.latencyMs)}</span>}
          </span>
          <span className="flex min-w-0 items-center gap-2">
            <span className="text-muted-foreground">Model</span>
            <span className="truncate font-medium">{modelName}</span>
          </span>
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground">Last synced</span>
            <TimeAgo value={p.lastSyncedAt} className="font-medium" />
          </span>
          {p.health.checkedAt && (
            <span className="text-xs text-muted-foreground">
              Checked <TimeAgo value={p.health.checkedAt} />
            </span>
          )}
        </div>
        {p.health.message && p.health.status !== "healthy" && <p className="-mt-3 text-xs text-muted-foreground">{p.health.message}</p>}

        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          <Metric label="Voices" value={formatNumber(p.voiceCount)} />
          <Metric label="Requests" value={formatNumber(p.usage.requestsThisMonth)} hint="this month" />
          <Metric label="Characters" value={formatNumber(p.usage.charactersThisMonth)} hint="this month" />
          <Metric label="Cost" value={formatCurrency(p.usage.costThisMonth)} hint="this month" />
          <Metric label="Error rate" value={formatPercent(p.usage.errorRate)} />
          <Metric label="Quota" value={quota ? `${Math.round((quota.used / Math.max(1, quota.limit)) * 100)}%` : "—"} hint={quota ? `${formatNumber(quota.used)} / ${formatNumber(quota.limit)}` : "after connecting"} />
        </dl>

        <CapabilityChips capabilities={p.capabilities} />

        {result && <TestResult result={result} onDismiss={() => setResult(null)} />}

        {canManage && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-4">
            <Button size="sm" variant={p.apiKeyMasked ? "outline" : "primary"} leftIcon={<KeyRound />} onClick={onApiKey}>
              {p.apiKeyMasked ? "API key" : "Add API key"}
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Settings2 />} onClick={onConfigure}>
              Configure
            </Button>
            <Button size="sm" variant="outline" leftIcon={<PlugZap />} loading={m.test.isPending} onClick={() => m.test.mutate(p, { onSuccess: setResult })}>
              Test connection
            </Button>
            <Button size="sm" variant="outline" leftIcon={<Activity />} loading={m.health.isPending} onClick={() => m.health.mutate(p)}>
              Health check
            </Button>
            <Button
              size="sm"
              variant="outline"
              leftIcon={<RefreshCw />}
              loading={m.sync.isPending}
              disabled={!live}
              title={live ? "Import this provider's voices into the library" : "Connect a live API key to sync voices"}
              onClick={() => m.sync.mutate(p)}
            >
              Sync voices
            </Button>
            {!p.isDefault && (
              <Button size="sm" variant="ghost" leftIcon={<CheckCircle2 />} disabled={!p.enabled} onClick={() => m.makeDefault.mutate(p)}>
                Set default
              </Button>
            )}
            {!p.isDefault && (
              <Button
                size="sm"
                variant="ghost"
                className="text-destructive sm:ml-auto"
                leftIcon={<Trash2 />}
                onClick={() =>
                  confirm({
                    title: `Remove ${p.name}?`,
                    description: "Its stored API key and synced voices are removed. Profiles using those voices will need a new voice.",
                    confirmLabel: "Remove provider",
                    destructive: true,
                    onConfirm: () => m.remove.mutateAsync(p),
                  })
                }
              >
                Remove
              </Button>
            )}
          </div>
        )}
      </Card>
    </motion.div>
  );
}
