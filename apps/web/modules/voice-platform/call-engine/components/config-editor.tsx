"use client";

import * as React from "react";
import { Badge, Button, Checkbox, FormField, Input, Label, Switch, Textarea, cn } from "@wavenexa/ui-components";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { SectionCard } from "@/foundation/shared";
import { ChoiceGroup, useAgentOptions, type CallEngineConfig, type CallRoutingRule, type CallStatus } from "../../shared";
import { INTENT_OPTIONS, SimpleSelect, type Option } from "./parts";

export type ConfigPatch = (fn: (draft: CallEngineConfig) => CallEngineConfig) => void;

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const TIMEZONES = ["Asia/Kolkata", "UTC", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "Europe/Madrid", "America/New_York", "America/Chicago", "America/Los_Angeles", "Australia/Sydney"];

type ConditionKind = "language" | "intent" | "number" | "vip" | "any";
const CONDITION_KINDS: Option[] = [
  { value: "language", label: "Caller language" },
  { value: "intent", label: "Detected intent" },
  { value: "number", label: "Phone number" },
  { value: "vip", label: "VIP caller" },
  { value: "any", label: "Any call" },
];
const parseCondition = (c: string): { kind: ConditionKind; value: string } => {
  const [k, ...rest] = c.split(":");
  const kind = (["language", "intent", "number", "vip", "any"].includes(k ?? "") ? k : "any") as ConditionKind;
  return { kind, value: rest.join(":") };
};
const buildCondition = (kind: ConditionKind, value: string) => (kind === "vip" || kind === "any" ? kind : `${kind}:${value}`);

const newRuleId = () => `vrr_${Math.random().toString(36).slice(2, 10)}`;

function useAgentSelectOptions() {
  const { data } = useAgentOptions();
  return React.useMemo(() => (data ?? []).filter((a) => a.status !== "ARCHIVED").map((a) => ({ value: a.id, label: a.status === "PUBLISHED" ? a.name : `${a.name} (${a.status.toLowerCase()})` })), [data]);
}

/* ------------------------------------------------------------------ routing */

function RuleRow({ rule, index, count, readOnly, agents, patch }: { rule: CallRoutingRule; index: number; count: number; readOnly: boolean; agents: Option[]; patch: ConfigPatch }) {
  const reduce = useReducedMotion();
  const { kind, value } = parseCondition(rule.condition);
  const update = (changes: Partial<CallRoutingRule>) => patch((d) => ({ ...d, routing: d.routing.map((r) => (r.id === rule.id ? { ...r, ...changes } : r)) }));
  const move = (dir: -1 | 1) =>
    patch((d) => {
      const list = [...d.routing].sort((a, b) => a.priority - b.priority);
      const i = list.findIndex((r) => r.id === rule.id);
      const j = i + dir;
      if (j < 0 || j >= list.length) return d;
      [list[i], list[j]] = [list[j]!, list[i]!];
      return { ...d, routing: list.map((r, k) => ({ ...r, priority: k + 1 })) };
    });
  const remove = () => patch((d) => ({ ...d, routing: d.routing.filter((r) => r.id !== rule.id).sort((a, b) => a.priority - b.priority).map((r, k) => ({ ...r, priority: k + 1 })) }));
  const id = `rule-${rule.id}`;
  return (
    <motion.li layout={!reduce} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, height: 0 }} className={cn("list-none rounded-xl border border-border bg-card p-3 shadow-xs", !rule.enabled && "opacity-70")}>
      <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
        <div className="flex items-center gap-2 lg:pb-2">
          <Badge variant="soft" size="sm" className="tabular-nums" aria-label={`Priority ${index + 1}`}>
            #{index + 1}
          </Badge>
          <Switch checked={rule.enabled} onCheckedChange={(v) => update({ enabled: v })} disabled={readOnly} aria-label={`Enable rule ${rule.name || index + 1}`} size="sm" />
        </div>
        <FormField label="Rule name" className="gap-1">
          <Input id={`${id}-name`} size="sm" value={rule.name} onChange={(e) => update({ name: e.target.value })} disabled={readOnly} maxLength={80} invalid={!rule.name.trim()} />
        </FormField>
        <div className="grid gap-1">
          <Label htmlFor={`${id}-kind`}>When</Label>
          <SimpleSelect id={`${id}-kind`} size="sm" value={kind} disabled={readOnly} options={CONDITION_KINDS} onChange={(k) => update({ condition: buildCondition((k ?? "any") as ConditionKind, k === "language" ? "hi-IN" : k === "intent" ? "billing" : "") })} />
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${id}-value`}>{kind === "language" ? "Language code" : kind === "intent" ? "Intent" : kind === "number" ? "Number ends with" : "Value"}</Label>
          {kind === "intent" ? (
            <SimpleSelect id={`${id}-value`} size="sm" value={value || null} disabled={readOnly} options={INTENT_OPTIONS.some((o) => o.value === value) || !value ? INTENT_OPTIONS : [{ value, label: value }, ...INTENT_OPTIONS]} onChange={(v) => update({ condition: buildCondition("intent", v ?? "") })} />
          ) : (
            <Input
              id={`${id}-value`}
              size="sm"
              value={kind === "vip" || kind === "any" ? "—" : value}
              disabled={readOnly || kind === "vip" || kind === "any"}
              placeholder={kind === "language" ? "hi-IN" : "+1 415"}
              onChange={(e) => update({ condition: buildCondition(kind, e.target.value) })}
            />
          )}
        </div>
        <div className="grid gap-1">
          <Label htmlFor={`${id}-agent`}>Route to</Label>
          <SimpleSelect id={`${id}-agent`} size="sm" value={rule.agentId} disabled={readOnly} options={agents} noneLabel="A person (fallback number)" onChange={(v) => update({ agentId: v })} />
        </div>
        {!readOnly && (
          <div className="flex items-center gap-1 lg:pb-0.5">
            <Button variant="ghost" size="icon-sm" onClick={() => move(-1)} disabled={index === 0} aria-label={`Move ${rule.name || "rule"} up`}>
              <ArrowUp />
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={() => move(1)} disabled={index === count - 1} aria-label={`Move ${rule.name || "rule"} down`}>
              <ArrowDown />
            </Button>
            <Button variant="ghost" size="icon-sm" className="text-destructive hover:bg-destructive/10" onClick={remove} aria-label={`Remove ${rule.name || "rule"}`}>
              <Trash2 />
            </Button>
          </div>
        )}
      </div>
    </motion.li>
  );
}

export function RoutingEditor({ draft, patch, readOnly }: { draft: CallEngineConfig; patch: ConfigPatch; readOnly: boolean }) {
  const agents = useAgentSelectOptions();
  const rules = [...draft.routing].sort((a, b) => a.priority - b.priority);
  const add = () => patch((d) => ({ ...d, routing: [...d.routing, { id: newRuleId(), name: "New rule", condition: "intent:billing", agentId: agents[0]?.value ?? null, priority: d.routing.length + 1, enabled: true }] }));
  return (
    <div className="grid gap-4">
      <SectionCard
        title="Routing rules"
        description="Evaluated top to bottom: the first enabled rule that matches decides who answers. Calls no rule matches go to the default agent."
        action={
          !readOnly && (
            <Button size="sm" leftIcon={<Plus />} onClick={add} disabled={draft.routing.length >= 50}>
              Add rule
            </Button>
          )
        }
      >
        {rules.length ? (
          <ol className="grid gap-2">
            <AnimatePresence initial={false}>
              {rules.map((r, i) => (
                <RuleRow key={r.id} rule={r} index={i} count={rules.length} readOnly={readOnly} agents={agents} patch={patch} />
              ))}
            </AnimatePresence>
          </ol>
        ) : (
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No rules yet: every call goes to the default agent.</p>
        )}
      </SectionCard>
      <div className="grid gap-4 lg:grid-cols-2">
        <SectionCard title="Default agent" description="Answers calls that no rule matches.">
          <FormField label="Default agent">
            <SimpleSelect value={draft.defaultAgentId} disabled={readOnly} options={agents} noneLabel="No default agent" onChange={(v) => patch((d) => ({ ...d, defaultAgentId: v }))} />
          </FormField>
        </SectionCard>
        <SectionCard title="Fallback" description="Used when the chosen agent is unavailable or the queue is full.">
          <div className="grid gap-4">
            <FormField label="Fallback agent">
              <SimpleSelect value={draft.fallback.agentId} disabled={readOnly} options={agents} noneLabel="No fallback agent" onChange={(v) => patch((d) => ({ ...d, fallback: { ...d.fallback, agentId: v } }))} />
            </FormField>
            <FormField label="Human fallback number" description="Callers are transferred here when no AI agent can take the call, and for rules that route to a person.">
              <Input value={draft.fallback.humanNumber ?? ""} disabled={readOnly} inputMode="tel" placeholder="+91 80 4719 2200" onChange={(e) => patch((d) => ({ ...d, fallback: { ...d.fallback, humanNumber: e.target.value || null } }))} />
            </FormField>
            <FormField label="Fallback message">
              <Textarea value={draft.fallback.message} disabled={readOnly} rows={2} maxLength={500} onChange={(e) => patch((d) => ({ ...d, fallback: { ...d.fallback, message: e.target.value } }))} />
            </FormField>
          </div>
        </SectionCard>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ business hours */

export function HoursEditor({ draft, patch, readOnly }: { draft: CallEngineConfig; patch: ConfigPatch; readOnly: boolean }) {
  const tzOptions = (TIMEZONES.includes(draft.businessHours.timezone) ? TIMEZONES : [draft.businessHours.timezone, ...TIMEZONES]).map((t) => ({ value: t, label: t.replace(/_/g, " ") }));
  const setDay = (day: number, changes: Partial<CallEngineConfig["businessHours"]["days"][number]>) =>
    patch((d) => ({ ...d, businessHours: { ...d.businessHours, days: d.businessHours.days.map((x) => (x.day === day ? { ...x, ...changes } : x)) } }));
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <SectionCard title="Weekly hours" description="When AI agents answer calls. Outside these hours the after-hours behaviour applies.">
        <div className="grid gap-4">
          <FormField label="Time zone" className="sm:max-w-xs">
            <SimpleSelect value={draft.businessHours.timezone} disabled={readOnly} options={tzOptions} onChange={(v) => v && patch((d) => ({ ...d, businessHours: { ...d.businessHours, timezone: v } }))} />
          </FormField>
          <ul className="grid gap-2">
            {WEEK_ORDER.map((dayNum) => {
              const day = draft.businessHours.days.find((x) => x.day === dayNum) ?? { day: dayNum, open: "09:00", close: "18:00", closed: true };
              const invalid = !day.closed && day.close <= day.open;
              const name = DAY_NAMES[dayNum]!;
              return (
                <li key={dayNum} className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl border border-border p-3 sm:grid-cols-[7rem_auto_minmax(0,1fr)]", invalid && "border-destructive/50")}>
                  <span className="text-sm font-semibold">{name}</span>
                  <label className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Switch checked={!day.closed} onCheckedChange={(v) => setDay(dayNum, { closed: !v })} disabled={readOnly} aria-label={`${name} open`} size="sm" />
                    {day.closed ? "Closed" : "Open"}
                  </label>
                  <div className="col-span-2 flex items-center gap-2 sm:col-span-1">
                    <Input type="time" size="sm" value={day.open} disabled={readOnly || day.closed} onChange={(e) => setDay(dayNum, { open: e.target.value })} aria-label={`${name} opening time`} className="min-w-0 flex-1" invalid={invalid} />
                    <span className="text-xs text-muted-foreground">to</span>
                    <Input type="time" size="sm" value={day.close} disabled={readOnly || day.closed} onChange={(e) => setDay(dayNum, { close: e.target.value })} aria-label={`${name} closing time`} className="min-w-0 flex-1" invalid={invalid} />
                  </div>
                  {invalid && <p className="col-span-full text-xs text-destructive">Closing time must be after opening time.</p>}
                </li>
              );
            })}
          </ul>
        </div>
      </SectionCard>
      <SectionCard title="After hours" description="What happens to calls outside business hours.">
        <div className="grid gap-4">
          <ChoiceGroup
            columns={2}
            label="After-hours behaviour"
            value={draft.afterHours}
            onChange={(v) => !readOnly && patch((d) => ({ ...d, afterHours: v }))}
            options={[
              { value: "voicemail", label: "Voicemail", description: "Play the greeting and record a message." },
              { value: "ai", label: "Keep answering", description: "AI agents answer around the clock." },
              { value: "forward", label: "Forward", description: "Forward to an on-call number." },
            ]}
            className="sm:grid-cols-1 lg:grid-cols-1"
          />
          {draft.afterHours === "forward" && (
            <FormField label="Forward to" required error={!draft.forwardNumber ? "Required when forwarding" : undefined}>
              <Input value={draft.forwardNumber ?? ""} disabled={readOnly} inputMode="tel" placeholder="+91 98765 43210" onChange={(e) => patch((d) => ({ ...d, forwardNumber: e.target.value || null }))} />
            </FormField>
          )}
        </div>
      </SectionCard>
    </div>
  );
}

/* ------------------------------------------------------------------ voicemail, retry, queue, recording */

const RETRY_STATUSES: { value: CallStatus; label: string }[] = [
  { value: "MISSED", label: "Missed" },
  { value: "FAILED", label: "Failed" },
  { value: "VOICEMAIL", label: "Voicemail" },
];

function ToggleRow({ id, label, description, checked, onChange, disabled }: { id: string; label: string; description?: string; checked: boolean; onChange: (v: boolean) => void; disabled: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        <Label htmlFor={id}>{label}</Label>
        {description && <p className="text-xs text-muted-foreground">{description}</p>}
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} />
    </div>
  );
}

const int = (v: string, fallback: number) => (Number.isFinite(Number(v)) && v !== "" ? Math.round(Number(v)) : fallback);

export function SettingsEditor({ draft, patch, readOnly }: { draft: CallEngineConfig; patch: ConfigPatch; readOnly: boolean }) {
  const v = draft.voicemail;
  const r = draft.retry;
  const q = draft.queue;
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <SectionCard title="Voicemail" description="Callers can leave a message when nobody can answer.">
        <div className="grid gap-4">
          <ToggleRow id="vm-enabled" label="Voicemail" description="Record a message after hours or when no agent is available." checked={v.enabled} disabled={readOnly} onChange={(x) => patch((d) => ({ ...d, voicemail: { ...d.voicemail, enabled: x } }))} />
          <FormField label="Greeting">
            <Textarea value={v.greeting} rows={3} maxLength={1000} disabled={readOnly || !v.enabled} onChange={(e) => patch((d) => ({ ...d, voicemail: { ...d.voicemail, greeting: e.target.value } }))} />
          </FormField>
          <ToggleRow id="vm-transcribe" label="Transcribe messages" checked={v.transcribe} disabled={readOnly || !v.enabled} onChange={(x) => patch((d) => ({ ...d, voicemail: { ...d.voicemail, transcribe: x } }))} />
          <FormField label="Notify email" description="Gets new voicemails with their transcript.">
            <Input type="email" value={v.notifyEmail ?? ""} disabled={readOnly || !v.enabled} placeholder="support@company.com" onChange={(e) => patch((d) => ({ ...d, voicemail: { ...d.voicemail, notifyEmail: e.target.value || null } }))} />
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Retry" description="Automatically call back missed and failed calls.">
        <div className="grid gap-4">
          <ToggleRow id="retry-enabled" label="Automatic retries" checked={r.enabled} disabled={readOnly} onChange={(x) => patch((d) => ({ ...d, retry: { ...d.retry, enabled: x } }))} />
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Max attempts" description="1–10, including the first call.">
              <Input type="number" min={1} max={10} value={r.maxAttempts} disabled={readOnly} onChange={(e) => patch((d) => ({ ...d, retry: { ...d.retry, maxAttempts: int(e.target.value, d.retry.maxAttempts) } }))} />
            </FormField>
            <FormField label="Interval (minutes)">
              <Input type="number" min={1} max={1440} value={r.intervalMinutes} disabled={readOnly} onChange={(e) => patch((d) => ({ ...d, retry: { ...d.retry, intervalMinutes: int(e.target.value, d.retry.intervalMinutes) } }))} />
            </FormField>
          </div>
          <fieldset className="grid gap-2">
            <legend className="mb-1 text-sm font-medium">Retry when a call is</legend>
            <div className="flex flex-wrap gap-4">
              {RETRY_STATUSES.map((s) => (
                <label key={s.value} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={r.onStatuses.includes(s.value)}
                    disabled={readOnly}
                    onCheckedChange={(c) => patch((d) => ({ ...d, retry: { ...d.retry, onStatuses: c ? [...new Set([...d.retry.onStatuses, s.value])] : d.retry.onStatuses.filter((x) => x !== s.value) } }))}
                  />
                  {s.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
      </SectionCard>
      <SectionCard title="Queue" description="Callers wait here until an agent is free.">
        <div className="grid gap-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Max wait (seconds)" description="10–1800">
              <Input type="number" min={10} max={1800} value={q.maxWaitSec} disabled={readOnly} onChange={(e) => patch((d) => ({ ...d, queue: { ...d.queue, maxWaitSec: int(e.target.value, d.queue.maxWaitSec) } }))} />
            </FormField>
            <FormField label="Max queue size" description="1–500 callers">
              <Input type="number" min={1} max={500} value={q.maxSize} disabled={readOnly} onChange={(e) => patch((d) => ({ ...d, queue: { ...d.queue, maxSize: int(e.target.value, d.queue.maxSize) } }))} />
            </FormField>
          </div>
          <FormField label="Hold message">
            <Textarea value={q.holdMessage} rows={2} maxLength={500} disabled={readOnly} onChange={(e) => patch((d) => ({ ...d, queue: { ...d.queue, holdMessage: e.target.value } }))} />
          </FormField>
        </div>
      </SectionCard>
      <SectionCard title="Recording" description="Retention and PII redaction are set in Voice Settings.">
        <div className="grid gap-4">
          <ToggleRow id="rec-enabled" label="Record calls" description="Recordings and transcripts appear under Recordings." checked={draft.recording.enabled} disabled={readOnly} onChange={(x) => patch((d) => ({ ...d, recording: { ...d.recording, enabled: x } }))} />
          <ToggleRow id="rec-announce" label="Announce recording" description="Callers hear that the call may be recorded." checked={draft.recording.announce} disabled={readOnly || !draft.recording.enabled} onChange={(x) => patch((d) => ({ ...d, recording: { ...d.recording, announce: x } }))} />
        </div>
      </SectionCard>
    </div>
  );
}
