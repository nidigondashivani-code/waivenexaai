import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { motion, useReducedMotion } from "framer-motion";
import { Alert, Badge, Button, Card, Skeleton, cn, toast } from "@wavenexa/ui";
import { AlertTriangle, ArrowRight, Bot, CheckCircle2, Pause, PhoneCall, Rocket, XCircle } from "lucide-react";
import { routes } from "@/config/routes";
import { TimeAgo } from "@/shared/views/components/display";
import { useCan } from "@/shared/services/hooks/use-organization";
import { AgentAvatarTile, AgentStatusBadge, PERSONALITIES, languageName, templateLabel, type VoiceAgent } from "@/features/voice-platform/shared";
import { useAgentMutations, useAgentReadiness, useKnowledgeOptions, useWorkflowOptions } from "@/features/voice-platform/agents/services/api";
import { AFTER_HOURS_OPTIONS, AGENT_ACTIONS, BUILDER_STEPS } from "@/features/voice-platform/agents/models/constants";
import { channelLabel } from "../agent-icons";

/* ------------------------------------------------------------- celebration */

function Celebration() {
  const reduce = useReducedMotion();
  const pieces = React.useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2;
        const dist = 90 + ((i * 37) % 70);
        return { x: Math.cos(angle) * dist, y: Math.sin(angle) * dist, rotate: (i * 53) % 360, size: 6 + (i % 3) * 2, tone: ["bg-primary", "bg-success", "bg-warning", "bg-info"][i % 4]!, round: i % 2 === 0 };
      }),
    [],
  );
  return (
    <div className="relative mx-auto grid size-28 place-items-center" aria-hidden>
      {!reduce &&
        pieces.map((p, i) => (
          <motion.span
            key={i}
            className={cn("absolute left-1/2 top-1/2", p.tone, p.round ? "rounded-full" : "rounded-sm")}
            style={{ width: p.size, height: p.size, marginLeft: -p.size / 2, marginTop: -p.size / 2 }}
            initial={{ x: 0, y: 0, opacity: 1, scale: 0.4, rotate: 0 }}
            animate={{ x: p.x, y: p.y, opacity: 0, scale: 1, rotate: p.rotate }}
            transition={{ duration: 1.1, ease: [0.16, 1, 0.3, 1], delay: 0.1 + (i % 4) * 0.03 }}
          />
        ))}
      {!reduce && <motion.span className="absolute inset-2 rounded-full bg-success/20" initial={{ scale: 0.6, opacity: 0.9 }} animate={{ scale: 1.6, opacity: 0 }} transition={{ duration: 1.2, ease: "easeOut" }} />}
      <motion.span
        className="grid size-20 place-items-center rounded-full bg-success text-success-foreground shadow-lg"
        initial={reduce ? false : { scale: 0, rotate: -30 }}
        animate={{ scale: 1, rotate: 0 }}
        transition={{ type: "spring", stiffness: 260, damping: 16 }}
      >
        <Rocket className="size-9" />
      </motion.span>
    </div>
  );
}

function PublishedState({ agent, onContinue }: { agent: VoiceAgent; onContinue: () => void }) {
  const reduce = useReducedMotion();
  return (
    <motion.div initial={reduce ? false : { opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="grid justify-items-center gap-5 rounded-2xl border border-success/30 bg-success/5 px-6 py-10 text-center" role="status">
      <Celebration />
      <div className="grid gap-1.5">
        <h3 className="text-2xl font-extrabold tracking-tight">{agent.name} is live!</h3>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          Version {agent.version} is published on {agent.deployment.channels.map(channelLabel).join(", ")}
          {agent.deployment.phoneNumber ? ` · ${agent.deployment.phoneNumber}` : ""}.
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        <Button asChild leftIcon={<Bot />}>
          <Link href={routes.voice.agents}>View agents</Link>
        </Button>
        <Button asChild variant="outline" leftIcon={<PhoneCall />}>
          <Link href={routes.voice.calls}>View call engine</Link>
        </Button>
        <Button variant="ghost" onClick={onContinue}>
          Keep editing
        </Button>
      </div>
    </motion.div>
  );
}

/* ------------------------------------------------------------------- step */

export function PublishStep({ agent, goTo, canEdit }: { agent: VoiceAgent; goTo: (step: number) => void; canEdit: boolean }) {
  const reduce = useReducedMotion();
  const canPublish = useCan("voice:publish") && canEdit && agent.enabled !== false;
  const readiness = useAgentReadiness(agent.id);
  const knowledge = useKnowledgeOptions();
  const workflows = useWorkflowOptions();
  const [justPublished, setJustPublished] = React.useState(false);
  const m = useAgentMutations({
    onError: (e) => {
      if (e.code !== "AGENT_NOT_READY") return false;
      void readiness.refetch();
      const missing = (e.details as { missing?: string[] } | undefined)?.missing ?? [];
      toast.error("Not ready to publish", { description: missing.length ? `Missing: ${missing.join(", ")}` : e.message });
      return true;
    },
  });

  if (justPublished && agent.status === "PUBLISHED") return <PublishedState agent={agent} onContinue={() => setJustPublished(false)} />;

  const r = readiness.data;
  const live = agent.status === "PUBLISHED";
  const sources = (knowledge.data ?? []).filter((k) => agent.knowledge.sourceIds.includes(k.id));
  const workflow = workflows.data?.find((w) => w.id === agent.workflow.workflowId);
  const personality = PERSONALITIES.find((p) => p.value === agent.personality.preset)?.label ?? agent.personality.preset;
  const memory = [agent.memory.conversation && "Conversation", agent.memory.customer && "Customer", agent.memory.organization && "Organization"].filter(Boolean) as string[];

  const summary: { step: number; rows: [string, React.ReactNode][] }[] = [
    { step: 1, rows: [["Name", agent.name], ["Role", agent.role || "—"], ["Department", agent.department?.name ?? "—"], ["Template", templateLabel(agent.template)]] },
    {
      step: 2,
      rows: [
        ["Profile", agent.voiceProfile?.name ?? "—"],
        ["Voice", agent.voiceProfile?.voiceName ?? "—"],
        ...((agent.personality as Record<string, unknown>)?.voiceChangerPresetName
          ? ([["Preset", String((agent.personality as Record<string, unknown>).voiceChangerPresetName)]] as [string, React.ReactNode][])
          : []),
      ],
    },
    { step: 3, rows: [["Personality", personality], ["Greeting", <span key="g" className="line-clamp-2">{agent.personality.greeting || "—"}</span>]] },
    { step: 4, rows: [["Primary", languageName(agent.languages.primary)], ["Also speaks", agent.languages.secondary.map(languageName).join(", ") || "—"], ["Auto-detect", agent.languages.autoDetect ? "On" : "Off"]] },
    { step: 5, rows: [["Sources", sources.length ? sources.map((s) => s.name).join(", ") : "None"], ["Website", agent.knowledge.websiteUrl ?? "—"]] },
    { step: 6, rows: [["Memory", memory.join(", ") || "Off"], ["Retention", `${agent.memory.retentionDays} days`]] },
    {
      step: 7,
      rows: [
        ["Workflow", workflow?.name ?? "None"],
        ["After hours", agent.workflow.businessHoursOnly ? (AFTER_HOURS_OPTIONS.find((o) => o.value === agent.workflow.afterHours)?.label ?? "—") : "Answers 24/7"],
        ["Actions", agent.workflow.actions.map((a) => AGENT_ACTIONS.find((x) => x.value === a)?.label ?? a).join(", ") || "—"],
        ["Transfers", `${agent.workflow.transferRules.length} rule${agent.workflow.transferRules.length === 1 ? "" : "s"}${agent.workflow.escalation.enabled ? " · escalation on" : ""}`],
      ],
    },
    { step: 8, rows: [["Channels", agent.deployment.channels.map(channelLabel).join(", ") || "None"], ["Phone", agent.deployment.phoneNumber ?? "—"], ["Website", agent.deployment.websiteDomain ?? "—"]] },
  ];

  const publish = () =>
    m.publish.mutate(agent, {
      onSuccess: (a) => {
        setJustPublished(true);
        toast.success(`${a.name} is live`, { description: `Version ${a.version} published.` });
      },
    });

  return (
    <div className="grid gap-6">
      <Card padding="sm" className="flex-row flex-wrap items-center gap-4">
        <AgentAvatarTile avatar={agent.avatar} name={agent.name} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="truncate text-lg font-bold">{agent.name}</h3>
            <AgentStatusBadge status={agent.status} />
            <Badge variant="outline" size="sm">
              v{agent.version}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            {live && agent.publishedAt ? (
              <>
                Live since <TimeAgo value={agent.publishedAt} />. Publishing again releases your latest changes as v{agent.version + 1}.
              </>
            ) : agent.status === "PAUSED" ? (
              "Paused: callers aren't answered. Publish to resume."
            ) : (
              "Review the checklist, then publish to start taking calls."
            )}
          </p>
        </div>
        {canPublish && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {live && (
              <Button variant="outline" leftIcon={<Pause />} onClick={() => m.pause.mutate(agent)} loading={m.pause.isPending}>
                Pause
              </Button>
            )}
            <Button leftIcon={<Rocket />} onClick={publish} loading={m.publish.isPending} disabled={!r?.ready} className="flex-1 sm:flex-none">
              {live ? "Publish changes" : agent.status === "PAUSED" ? "Resume" : "Publish agent"}
            </Button>
          </div>
        )}
      </Card>
      {!canPublish && <Alert variant="neutral" title="Publishing needs the voice:publish permission">Ask a manager or admin to publish this agent once it's ready.</Alert>}

      <section aria-labelledby="readiness-heading" className="grid gap-3">
        <div className="flex flex-wrap items-end justify-between gap-2">
          <h3 id="readiness-heading" className="text-sm font-bold">
            Readiness checklist
          </h3>
          {r && (
            <span className={cn("text-xs font-semibold", r.ready ? "text-success-700 dark:text-success" : "text-destructive")}>
              {r.ready ? (r.warnings.length ? `Ready · ${r.warnings.length} recommendation${r.warnings.length === 1 ? "" : "s"}` : "Ready to publish") : `${r.missing.length} required item${r.missing.length === 1 ? "" : "s"} missing`}
            </span>
          )}
        </div>
        {!r ? (
          <div className="grid gap-2 sm:grid-cols-2">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-14 rounded-xl" />
            ))}
          </div>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {r.items.map((item, i) => (
              <motion.li
                key={item.key}
                initial={reduce ? false : { opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03 }}
                className={cn(
                  "flex items-start gap-3 rounded-xl border p-3",
                  item.ok ? "border-success/25 bg-success/5" : item.required ? "border-destructive/30 bg-destructive/5" : "border-warning/30 bg-warning/5",
                )}
              >
                {item.ok ? (
                  <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
                ) : item.required ? (
                  <XCircle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                ) : (
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning-600 dark:text-warning" aria-hidden />
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {item.label}
                    <span className="sr-only">{item.ok ? " — done" : item.required ? " — required" : " — recommended"}</span>
                  </p>
                  {!item.ok && <p className="text-xs text-muted-foreground">{item.hint}</p>}
                </div>
                {!item.ok && (
                  <Button type="button" variant="ghost" size="xs" rightIcon={<ArrowRight />} onClick={() => goTo(item.step)}>
                    {item.required ? "Fix" : "Review"}
                  </Button>
                )}
              </motion.li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="summary-heading" className="grid gap-3">
        <h3 id="summary-heading" className="text-sm font-bold">
          Summary
        </h3>
        <div className="grid gap-3 md:grid-cols-2">
          {summary.map((s) => {
            const meta = BUILDER_STEPS[s.step - 1]!;
            return (
              <div key={s.step} className="min-w-0 rounded-2xl border border-border bg-card p-4 transition-shadow hover:shadow-sm">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <p className="flex min-w-0 items-center gap-2 text-sm font-semibold">
                    <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-soft text-2xs font-bold text-primary-soft-foreground">{s.step}</span>
                    <span className="truncate">{meta.title}</span>
                  </p>
                  <Button type="button" variant="link" size="xs" onClick={() => goTo(s.step)} aria-label={`Edit ${meta.title}`}>
                    Edit
                  </Button>
                </div>
                <dl className="grid gap-1.5 text-sm">
                  {s.rows.map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-2">
                      <dt className="text-muted-foreground">{k}</dt>
                      <dd className="min-w-0 break-words font-medium">{v}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
