import * as React from "react";
import { Link } from "@/shared/controllers/router";
import { motion, useReducedMotion } from "framer-motion";
import { Alert, Badge, Button, EmptyState, FormField, Input, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Skeleton, Spinner, Switch, cn } from "@wavenexa/ui";
import {
  BookOpen,
  Brain,
  Building2,
  CalendarDays,
  Check,
  Clock,
  Database,
  FileText,
  Globe,
  HelpCircle,
  Mail,
  MessageCircle,
  Mic,
  Plug,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserRound,
  Users,
  Volume2,
  Workflow as WorkflowIcon,
  Wrench,
  type LucideIcon,
} from "lucide-react";
import { routes } from "@/config/routes";
import { TimeAgo } from "@/shared/views/components/display";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { useCan } from "@/shared/services/hooks/use-organization";
import { UploadKnowledgeDialog } from "@/features/voice-platform/knowledge/views/components/upload-knowledge-dialog";
import { DisabledBadge } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { TagInput } from "@/shared/views/components/pickers";
import { AgentPicker, ChoiceGroup, DEPLOYMENT_CHANNELS, KNOWLEDGE_TYPES, type KnowledgeSourceType, type WorkflowStepType } from "@/features/voice-platform/shared";
import { useKnowledgeOptions, useWorkflowOptions } from "@/features/voice-platform/agents/services/api";
import { AFTER_HOURS_OPTIONS, AGENT_ACTIONS, TRANSFER_TARGET_TYPES } from "@/features/voice-platform/agents/models/constants";
import { CHANNEL_ICONS } from "../agent-icons";
import { FieldError, FieldGroup, SwitchRow, type StepProps } from "./fields";

export const KNOWLEDGE_ICONS: Record<KnowledgeSourceType, LucideIcon> = {
  knowledge_base: BookOpen,
  document: FileText,
  faq: HelpCircle,
  policy: ShieldCheck,
  database: Database,
  api: Plug,
  workflow: WorkflowIcon,
  rag: Sparkles,
};

export const STEP_ICONS: Record<WorkflowStepType, LucideIcon> = {
  agent_input: Mic,
  knowledge_search: Search,
  tool: Wrench,
  api_call: Globe,
  crm: Users,
  calendar: CalendarDays,
  email: Mail,
  whatsapp: MessageCircle,
  generate_response: Sparkles,
  voice_output: Volume2,
};

const typeLabel = (t: KnowledgeSourceType) => KNOWLEDGE_TYPES.find((x) => x.value === t)?.label ?? t;

/* ----------------------------------------------------------- 5 Knowledge base */

export function KnowledgeStep({ form, set, errors, sector }: StepProps) {
  const canUpload = useCan("voice:create", "knowledge:manage");
  const [adding, setAdding] = React.useState(false);
  const reduce = useReducedMotion();
  const k = form.knowledge;
  const setK = (patch: Partial<typeof k>) => set({ knowledge: { ...k, ...patch } });
  const { data, isLoading } = useKnowledgeOptions();
  const toggle = (id: string) => setK({ sourceIds: k.sourceIds.includes(id) ? k.sourceIds.filter((x) => x !== id) : [...k.sourceIds, id] });
  return (
    <div className="grid gap-6">
      <FieldGroup
        title="Knowledge sources"
        description={`${k.sourceIds.length} selected — the agent only answers from what you connect.`}
        action={
          <div className="flex flex-wrap gap-2">
            {canUpload && (
              <Button type="button" size="sm" leftIcon={<Plus />} onClick={() => setAdding(true)}>
                Add knowledge
              </Button>
            )}
            <Button asChild variant="ghost" size="sm">
              <Link href={routes.voice.knowledge}>Manage sources</Link>
            </Button>
          </div>
        }
      >
        {isLoading ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-20 rounded-2xl" />
            ))}
          </div>
        ) : !data?.length ? (
          <EmptyState icon={<BookOpen />} title="No knowledge sources" description="Upload documents, FAQs, policies or product information so the agent can answer accurately." />
        ) : (
          <div role="group" aria-label="Knowledge sources" className="grid gap-3 sm:grid-cols-2">
            {data.map((s, i) => {
              const on = k.sourceIds.includes(s.id);
              const Icon = KNOWLEDGE_ICONS[s.type];
              return (
                <motion.button
                  key={s.id}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(s.id)}
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.025 }}
                  className={cn(
                    "flex min-w-0 items-start gap-3 rounded-2xl border bg-card p-3.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                    on ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm",
                  )}
                >
                  <span className={cn("grid size-9 shrink-0 place-items-center rounded-xl", on ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
                    <Icon className="size-4" aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{s.name}</span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>{typeLabel(s.type)}</span>
                      <span aria-hidden>·</span>
                      <span className="tabular-nums">{s.itemLabel}</span>
                      <SourceStatus status={s.status} />
                      <DisabledBadge enabled={s.enabled} />
                    </span>
                    {s.lastSyncedAt && (
                      <span className="mt-0.5 block text-2xs text-muted-foreground">
                        Synced <TimeAgo value={s.lastSyncedAt} />
                      </span>
                    )}
                  </span>
                  <span className={cn("grid size-5 shrink-0 place-items-center rounded-md border", on ? "border-primary bg-primary text-primary-foreground" : "border-border")} aria-hidden>
                    {on && <Check className="size-3" />}
                  </span>
                </motion.button>
              );
            })}
          </div>
        )}
      </FieldGroup>

      <FieldGroup title="Content types" description="Which kinds of content the agent may quote from.">
        <div className="grid gap-3 md:grid-cols-3">
          <SwitchRow icon={<HelpCircle />} title="FAQs" description="Short approved answers." checked={k.faqs} onChange={(faqs) => setK({ faqs })} />
          <SwitchRow icon={<FileText />} title="Documents" description="Guides, manuals and release notes." checked={k.documents} onChange={(documents) => setK({ documents })} />
          <SwitchRow icon={<ShieldCheck />} title="Policies" description="Refund, privacy and compliance rules." checked={k.policies} onChange={(policies) => setK({ policies })} />
        </div>
      </FieldGroup>

      <FormField label="Website URL" error={errors.websiteUrl} description="Optional: public pages the agent may reference.">
        <Input id="agent-website-url" type="url" inputMode="url" value={k.websiteUrl ?? ""} onChange={(e) => setK({ websiteUrl: e.target.value || null })} placeholder="https://example.com" />
      </FormField>

      <MountOnOpen open={adding}>
        <UploadKnowledgeDialog
          open={adding}
          onOpenChange={setAdding}
          department={sector}
          onAdded={({ source }, added) =>
            // Connect it, and switch on the content types just added: otherwise the agent would not use them.
            setK({
              sourceIds: k.sourceIds.includes(source.id) ? k.sourceIds : [...k.sourceIds, source.id],
              faqs: k.faqs || added.faqs,
              documents: k.documents || added.documents,
              policies: k.policies || added.policies,
            })
          }
        />
      </MountOnOpen>
    </div>
  );
}

export function SourceStatus({ status }: { status: "SYNCED" | "SYNCING" | "ERROR" | "PENDING" }) {
  const map = { SYNCED: ["success", "Synced"], SYNCING: ["info", "Syncing"], ERROR: ["destructive", "Error"], PENDING: ["secondary", "Pending"] } as const;
  const [variant, label] = map[status];
  return (
    <Badge variant={variant} size="sm" className="gap-1">
      {status === "SYNCING" ? <Spinner className="size-2.5" /> : <span className="size-1.5 rounded-full bg-current" aria-hidden />}
      {label}
    </Badge>
  );
}

/* ------------------------------------------------------------------ 6 Memory */

const RETENTION_PRESETS = [7, 30, 90, 180, 365];

export function MemoryStep({ form, set, errors }: StepProps) {
  const m = form.memory;
  const setM = (patch: Partial<typeof m>) => set({ memory: { ...m, ...patch } });
  const anyOn = m.conversation || m.customer || m.organization;
  return (
    <div className="grid gap-6">
      <div className="grid gap-3">
        <SwitchRow
          icon={<Brain />}
          title="Conversation memory"
          description="Remembers everything said earlier in the same call, so callers never repeat themselves."
          checked={m.conversation}
          onChange={(conversation) => setM({ conversation })}
        />
        <SwitchRow
          icon={<UserRound />}
          title="Customer memory"
          description="Recognises returning callers and recalls past calls, preferences and open issues."
          checked={m.customer}
          onChange={(customer) => setM({ customer })}
        />
        <SwitchRow
          icon={<Building2 />}
          title="Organization memory"
          description="Learns shared facts across calls (new offers, outages) that every agent should know."
          checked={m.organization}
          onChange={(organization) => setM({ organization })}
        />
      </div>
      <FieldGroup title="Retention" description="How long remembered details are kept before they're deleted automatically.">
        <div className="flex flex-wrap items-center gap-2">
          {RETENTION_PRESETS.map((d) => (
            <Button key={d} type="button" size="sm" variant={m.retentionDays === d ? "soft" : "outline"} aria-pressed={m.retentionDays === d} onClick={() => setM({ retentionDays: d })} disabled={!anyOn}>
              {d === 365 ? "1 year" : `${d} days`}
            </Button>
          ))}
          <div className="flex items-center gap-2">
            <Input
              id="agent-retention"
              type="number"
              min={1}
              max={3650}
              value={m.retentionDays}
              onChange={(e) => setM({ retentionDays: Math.round(Number(e.target.value) || 0) })}
              className="w-24"
              aria-label="Retention in days"
              aria-invalid={!!errors.retentionDays}
              disabled={!anyOn}
            />
            <span className="text-sm text-muted-foreground">days</span>
          </div>
        </div>
        <FieldError>{errors.retentionDays}</FieldError>
        {!anyOn && <p className="text-xs text-muted-foreground">Memory is off: nothing is remembered after the call ends.</p>}
      </FieldGroup>
    </div>
  );
}

/* ---------------------------------------------------------------- 7 Workflow */

export function WorkflowStep({ form, set, errors }: StepProps) {
  const reduce = useReducedMotion();
  const w = form.workflow;
  const setW = (patch: Partial<typeof w>) => set({ workflow: { ...w, ...patch } });
  const setE = (patch: Partial<typeof w.escalation>) => setW({ escalation: { ...w.escalation, ...patch } });
  const { data, isLoading } = useWorkflowOptions();
  const rules = w.transferRules;
  const setRule = (i: number, patch: Partial<(typeof rules)[number]>) => setW({ transferRules: rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const options = [{ id: null, name: "No workflow", description: "Answer from knowledge only, no automated actions.", steps: [] as { type: WorkflowStepType; enabled: boolean }[], status: "" }, ...(data ?? [])];

  return (
    <div className="grid gap-7">
      <FieldGroup
        title="Workflow"
        description="The pipeline that runs on each caller turn."
        action={
          <Button asChild variant="ghost" size="sm">
            <Link href={routes.voice.workflow}>Open workflow editor</Link>
          </Button>
        }
      >
        {isLoading ? (
          <Skeleton className="h-28 rounded-2xl" />
        ) : (
          <div role="radiogroup" aria-label="Workflow" className="grid gap-3 md:grid-cols-2">
            {options.map((wf, i) => {
              const on = w.workflowId === wf.id;
              const enabled = wf.steps.filter((s) => s.enabled);
              return (
                <motion.button
                  key={wf.id ?? "none"}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  onClick={() => setW({ workflowId: wf.id })}
                  initial={reduce ? false : { opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.03 }}
                  className={cn(
                    "flex min-w-0 flex-col gap-2.5 rounded-2xl border bg-card p-4 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
                    on ? "border-primary bg-primary/5 ring-1 ring-primary/30" : "border-border hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-sm",
                  )}
                >
                  <span className="flex items-start justify-between gap-2">
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{wf.name}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground">{wf.description}</span>
                    </span>
                    {wf.status && (
                      <Badge variant={wf.status === "ACTIVE" ? "success" : wf.status === "PAUSED" ? "warning" : "secondary"} size="sm">
                        {wf.status.toLowerCase()}
                      </Badge>
                    )}
                  </span>
                  {enabled.length > 0 && (
                    <span className="flex flex-wrap items-center gap-1" aria-label={`${enabled.length} enabled steps`}>
                      {enabled.map((s, j) => {
                        const Icon = STEP_ICONS[s.type];
                        return (
                          <React.Fragment key={`${s.type}-${j}`}>
                            {j > 0 && <span className="h-px w-2 bg-border" aria-hidden />}
                            <span className={cn("grid size-6 place-items-center rounded-md", on ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                              <Icon className="size-3" aria-hidden />
                            </span>
                          </React.Fragment>
                        );
                      })}
                    </span>
                  )}
                </motion.button>
              );
            })}
          </div>
        )}
      </FieldGroup>

      <FieldGroup title="Hours" description="When the agent answers.">
        <div className="grid gap-3">
          <SwitchRow icon={<Clock />} title="Business hours only" description="Outside the call engine's business hours, the after-hours behavior applies." checked={w.businessHoursOnly} onChange={(businessHoursOnly) => setW({ businessHoursOnly })} />
          {w.businessHoursOnly && (
            <ChoiceGroup label="After-hours behavior" options={AFTER_HOURS_OPTIONS} value={w.afterHours} onChange={(afterHours) => setW({ afterHours })} columns={4} />
          )}
        </div>
      </FieldGroup>

      <FieldGroup title="Escalation" description="Hand the call to a person when it goes off track.">
        <SwitchRow icon={<ShieldAlert />} title="Enable escalation" description="Escalate on negative sentiment or trigger keywords." checked={w.escalation.enabled} onChange={(enabled) => setE({ enabled })} />
        {w.escalation.enabled && (
          <div className="grid gap-4 rounded-2xl border border-border bg-muted/20 p-4 md:grid-cols-2">
            <div className="flex items-center justify-between gap-3 md:col-span-2">
              <label htmlFor="esc-sentiment" className="text-sm font-medium">
                Escalate on negative sentiment
              </label>
              <Switch id="esc-sentiment" checked={w.escalation.negativeSentiment} onCheckedChange={(negativeSentiment) => setE({ negativeSentiment })} />
            </div>
            <FormField label="Trigger keywords" description="Press Enter after each keyword.">
              <TagInput id="esc-keywords" value={w.escalation.keywords} onChange={(keywords) => setE({ keywords })} placeholder="manager, complaint…" max={30} />
            </FormField>
            <FormField label="Escalate to" required error={errors.escalationTarget} description="A team, department or phone number.">
              <Input id="esc-target" value={w.escalation.target} onChange={(e) => setE({ target: e.target.value })} placeholder="Customer Success" maxLength={80} />
            </FormField>
          </div>
        )}
      </FieldGroup>

      <FieldGroup
        title="Transfer rules"
        description="Route specific intents or keywords to the right place."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            leftIcon={<Plus />}
            onClick={() => setW({ transferRules: [...rules, { id: `tr_new_${Date.now().toString(36)}`, when: "intent:", target: "", targetType: "department", warm: true }] })}
            disabled={rules.length >= 20}
          >
            Add rule
          </Button>
        }
      >
        {rules.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No transfer rules. Calls are only transferred through escalation.</p>
        ) : (
          <ul className="grid gap-3">
            {rules.map((r, i) => (
              <motion.li key={r.id} layout={!reduce} initial={reduce ? false : { opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="grid gap-3 rounded-2xl border border-border bg-card p-3.5 sm:grid-cols-[minmax(0,1fr)_9rem_minmax(0,1fr)_auto] sm:items-start">
                <FormField label="When" error={errors[`rule.${i}.when`]}>
                  <Input id={`rule-${i}-when`} value={r.when} onChange={(e) => setRule(i, { when: e.target.value })} placeholder="intent:billing" />
                </FormField>
                <FormField label="Target type">
                  <Select value={r.targetType} onValueChange={(v) => setRule(i, { targetType: v as typeof r.targetType, target: "" })}>
                    <SelectTrigger id={`rule-${i}-type`} className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {TRANSFER_TARGET_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>
                          {t.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Target" error={errors[`rule.${i}.target`]}>
                  {r.targetType === "agent" ? (
                    <AgentPicker id={`rule-${i}-target`} value={r.target || null} onChange={(v) => setRule(i, { target: v ?? "" })} />
                  ) : (
                    <Input id={`rule-${i}-target`} value={r.target} onChange={(e) => setRule(i, { target: e.target.value })} placeholder={r.targetType === "phone" ? "+1 415 555 0100" : r.targetType === "team" ? "Support tier 2" : "Finance desk"} />
                  )}
                </FormField>
                <div className="flex items-center justify-between gap-3 sm:flex-col sm:items-end sm:pt-7">
                  <label className="flex items-center gap-2 text-xs font-medium">
                    <Switch size="sm" checked={r.warm} onCheckedChange={(warm) => setRule(i, { warm })} aria-label="Warm transfer" />
                    Warm
                  </label>
                  <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove rule ${i + 1}`} onClick={() => setW({ transferRules: rules.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </div>
              </motion.li>
            ))}
          </ul>
        )}
      </FieldGroup>

      <FieldGroup title="Actions" description="What the agent is allowed to do during a call.">
        <ChoiceGroup multiple label="Actions" options={AGENT_ACTIONS} value={w.actions} onChange={(actions) => setW({ actions })} columns={3} />
      </FieldGroup>
    </div>
  );
}

/* -------------------------------------------------------------- 8 Deployment */

export function DeploymentStep({ form, set, errors }: StepProps) {
  const d = form.deployment;
  const setD = (patch: Partial<typeof d>) => set({ deployment: { ...d, ...patch } });
  const options = DEPLOYMENT_CHANNELS.map((c) => {
    const Icon = CHANNEL_ICONS[c.value];
    return { ...c, icon: <Icon className="size-4" /> };
  });
  return (
    <div className="grid gap-6">
      <FieldGroup title="Channels" description="Where callers can reach this agent.">
        <ChoiceGroup multiple label="Deployment channels" options={options} value={d.channels} onChange={(channels) => setD({ channels })} columns={3} />
        <FieldError>{errors.channels}</FieldError>
      </FieldGroup>

      {(d.channels.includes("phone") || d.channels.includes("website")) && (
        <div className="grid gap-5 md:grid-cols-2">
          {d.channels.includes("phone") && (
            <FormField label="Phone number" required error={errors.phoneNumber} description="International format. Each number can belong to one agent.">
              <Input id="agent-phone" type="tel" inputMode="tel" value={d.phoneNumber ?? ""} onChange={(e) => setD({ phoneNumber: e.target.value || null })} placeholder="+1 415 555 0100" />
            </FormField>
          )}
          {d.channels.includes("website") && (
            <FormField label="Website domain" error={errors.websiteDomain} description="Where the voice widget is embedded.">
              <Input id="agent-domain" value={d.websiteDomain ?? ""} onChange={(e) => setD({ websiteDomain: e.target.value || null })} placeholder="example.com" />
            </FormField>
          )}
        </div>
      )}

      <Alert variant="info" title="This saves the deployment configuration only">
        Telephony carriers, CRM, WhatsApp, Slack and Teams connectors are configured later by an admin. Until then, calls on these channels run in simulation.
      </Alert>
    </div>
  );
}
