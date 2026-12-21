import * as React from "react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  FormField,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Textarea,
  cn,
} from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Activity, Bot, Copy, MoreHorizontal, Plus, RotateCcw, Save, Trash2, Workflow as WorkflowIcon } from "lucide-react";
import { EmptyCard, ErrorState, formatNumber, useCan, useConfirm } from "@/shared";
import { AgentMultiPicker, VoicePage, formatLatency, formatPercent, type VoiceWorkflow } from "@/features/voice-platform/shared";
import { useWorkflowMutations, useWorkflows, type WorkflowInput } from "@/features/voice-platform/workflow/services/api";
import { Pipeline } from "@/features/voice-platform/workflow/views/components/pipeline";
import { STEP_ICONS, WORKFLOW_STATUSES } from "@/features/voice-platform/workflow/views/components/step-meta";
import { TestRunPanel } from "@/features/voice-platform/workflow/views/components/test-run-panel";

type Draft = Required<Pick<VoiceWorkflow, "name" | "description" | "status" | "steps" | "agentIds">>;
const toDraft = (w: VoiceWorkflow): Draft => ({ name: w.name, description: w.description, status: w.status, steps: structuredClone(w.steps), agentIds: [...w.agentIds] });
const same = (a: Draft, b: Draft) => JSON.stringify({ ...a, agentIds: [...a.agentIds].sort() }) === JSON.stringify({ ...b, agentIds: [...b.agentIds].sort() });

function StatusBadge({ status }: { status: VoiceWorkflow["status"] }) {
  const s = WORKFLOW_STATUSES.find((x) => x.value === status)!;
  return (
    <Badge variant={s.variant} size="sm" className="gap-1.5">
      <span className="size-1.5 rounded-full bg-current" aria-hidden />
      {s.label}
    </Badge>
  );
}

function WorkflowListItem({ w, selected, onSelect, index }: { w: VoiceWorkflow; selected: boolean; onSelect: () => void; index: number }) {
  const reduce = useReducedMotion();
  const enabled = w.steps.filter((s) => s.enabled);
  return (
    <motion.li initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}>
      <button
        type="button"
        onClick={onSelect}
        aria-current={selected ? "true" : undefined}
        className={cn(
          "grid w-full min-w-0 gap-2 rounded-2xl border p-3.5 text-left transition-all duration-200 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
          selected ? "border-primary bg-primary/5 shadow-sm ring-1 ring-primary/25" : "border-border bg-card hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md",
        )}
      >
        <div className="flex min-w-0 items-start justify-between gap-2">
          <span className="min-w-0 truncate font-semibold">{w.name}</span>
          <StatusBadge status={w.status} />
        </div>
        <p className="line-clamp-2 text-xs text-muted-foreground">{w.description || "No description."}</p>
        <div className="flex min-w-0 flex-wrap items-center gap-0.5" aria-label={`${enabled.length} of ${w.steps.length} steps enabled`}>
          {w.steps.map((s) => {
            const Icon = STEP_ICONS[s.type];
            return (
              <span key={s.id} className={cn("grid size-5 place-items-center rounded-md", s.enabled ? "bg-primary-soft text-primary-soft-foreground" : "bg-muted text-muted-foreground/50")} title={s.label} aria-hidden>
                <Icon className="size-3" />
              </span>
            );
          })}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <Bot className="size-3" aria-hidden /> {w.agentIds.length} agent{w.agentIds.length === 1 ? "" : "s"}
          </span>
          <span className="inline-flex items-center gap-1">
            <Activity className="size-3" aria-hidden /> {formatNumber(w.stats.runsToday)} runs today
          </span>
          {w.stats.avgLatencyMs > 0 && <span className="tabular-nums">{formatLatency(w.stats.avgLatencyMs)} avg</span>}
        </div>
      </button>
    </motion.li>
  );
}

function NewWorkflowDialog({ open, onOpenChange, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: (w: VoiceWorkflow) => void }) {
  const { create } = useWorkflowMutations();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (open) {
      setName("");
      setDescription("");
      setError(null);
    }
  }, [open]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (name.trim().length < 2) return setError("Enter a name (at least 2 characters).");
    create.mutate(
      { name: name.trim(), description: description.trim() },
      {
        onSuccess: (w) => {
          onOpenChange(false);
          onCreated(w);
        },
      },
    );
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <form onSubmit={submit} className="grid gap-5" noValidate>
          <DialogHeader>
            <DialogTitle>New workflow</DialogTitle>
            <DialogDescription>Starts from the standard pipeline: voice input, knowledge search, response and voice output. Enable more steps after.</DialogDescription>
          </DialogHeader>
          <FormField label="Name" required error={error ?? undefined}>
            <Input id="wf-new-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="e.g. After-hours triage" autoFocus />
          </FormField>
          <FormField label="Description">
            <Textarea id="wf-new-description" value={description} onChange={(e) => setDescription(e.target.value)} maxLength={500} rows={2} />
          </FormField>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create workflow
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function WorkflowEditor({ workflow, onDuplicated, onDeleted }: { workflow: VoiceWorkflow; onDuplicated: (w: VoiceWorkflow) => void; onDeleted: () => void }) {
  const reduce = useReducedMotion();
  const canCreate = useCan("voice:create");
  // A workflow shared with the organization is used by everyone and changed by its creator or an owner.
  const canEdit = canCreate && workflow.canEdit !== false;
  const canDelete = useCan("voice:delete") && workflow.canEdit !== false;
  const confirm = useConfirm();
  const { update, duplicate, remove } = useWorkflowMutations();
  const saved = React.useMemo(() => toDraft(workflow), [workflow]);
  const [draft, setDraft] = React.useState<Draft>(saved);
  const dirty = !same(draft, saved);
  const dirtyRef = React.useRef(dirty);
  dirtyRef.current = dirty;

  // A different workflow (or fresh server data while nothing is edited) resets the form.
  const lastId = React.useRef(workflow.id);
  React.useEffect(() => {
    if (lastId.current !== workflow.id || !dirtyRef.current) setDraft(saved);
    lastId.current = workflow.id;
  }, [workflow.id, saved]);

  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => ({ ...d, [k]: v }));
  const save = () => {
    const body: WorkflowInput = {};
    (Object.keys(draft) as (keyof Draft)[]).forEach((k) => {
      if (JSON.stringify(draft[k]) !== JSON.stringify(saved[k])) Object.assign(body, { [k]: draft[k] });
    });
    update.mutate({ id: workflow.id, body }, { onSuccess: (w) => setDraft(toDraft(w)) });
  };

  const enabledCount = draft.steps.filter((s) => s.enabled).length;

  return (
    <motion.div key={workflow.id} initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }} className="grid min-w-0 gap-4">
      <Card className="gap-4">
        <div className="flex min-w-0 flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-lg font-bold">{saved.name}</h2>
              <StatusBadge status={saved.status} />
              {dirty && (
                <Badge variant="warning" size="sm">
                  Unsaved changes
                </Badge>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
              {enabledCount} of {draft.steps.length} steps on · {formatNumber(workflow.stats.runsToday)} runs today
              {workflow.stats.runsToday > 0 && ` · ${formatPercent(workflow.stats.successRate)} success · ${formatLatency(workflow.stats.avgLatencyMs)} avg`}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {dirty && (
              <Button variant="ghost" size="sm" leftIcon={<RotateCcw />} onClick={() => setDraft(saved)}>
                Discard
              </Button>
            )}
            {canEdit && (
              <Button size="sm" leftIcon={<Save />} onClick={save} disabled={!dirty} loading={update.isPending}>
                Save
              </Button>
            )}
            {(canCreate || canDelete) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="icon-sm" aria-label="More workflow actions">
                    <MoreHorizontal />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {canCreate && (
                    <DropdownMenuItem onSelect={() => duplicate.mutate(workflow, { onSuccess: onDuplicated })}>
                      <Copy /> Duplicate
                    </DropdownMenuItem>
                  )}
                  {canDelete && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem
                        variant="destructive"
                        onSelect={() =>
                          confirm({
                            title: `Delete ${workflow.name}?`,
                            description:
                              workflow.agentIds.length > 0
                                ? `${workflow.agentIds.length} agent${workflow.agentIds.length === 1 ? " uses" : "s use"} this workflow and will be left without one: they keep answering from knowledge but stop taking actions.`
                                : "This workflow isn't used by any agent.",
                            confirmLabel: "Delete workflow",
                            destructive: true,
                            onConfirm: () => remove.mutateAsync(workflow).then(onDeleted),
                          })
                        }
                      >
                        <Trash2 /> Delete
                      </DropdownMenuItem>
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
          <FormField label="Name" required>
            <Input id="wf-name" value={draft.name} onChange={(e) => set("name", e.target.value)} maxLength={80} disabled={!canEdit} />
          </FormField>
          <div className="grid gap-2">
            <Label htmlFor="wf-status">Status</Label>
            <Select value={draft.status} onValueChange={(v: VoiceWorkflow["status"]) => set("status", v)} disabled={!canEdit}>
              <SelectTrigger id="wf-status">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WORKFLOW_STATUSES.map((s) => (
                  <SelectItem key={s.value} value={s.value}>
                    {s.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        <FormField label="Description">
          <Textarea id="wf-description" value={draft.description} onChange={(e) => set("description", e.target.value)} rows={2} maxLength={500} disabled={!canEdit} />
        </FormField>
        <FormField label="Assigned agents" description="Each agent runs one workflow: assigning an agent here moves it from its current workflow.">
          <AgentMultiPicker id="wf-agents" value={draft.agentIds} onChange={(v) => set("agentIds", v)} />
        </FormField>
      </Card>

      <div className="grid min-w-0 gap-4 @7xl/workspace:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <Card className="min-w-0 gap-3">
          <div className="min-w-0">
            <h3 className="font-semibold">Pipeline</h3>
            <p className="text-sm text-muted-foreground">Every call flows top to bottom. Switch steps on or off, configure them and reorder the middle steps.</p>
          </div>
          <Pipeline steps={draft.steps} onChange={(s) => set("steps", s)} readOnly={!canEdit} />
        </Card>
        <div className="min-w-0">
          <div className="@7xl/workspace:sticky @7xl/workspace:top-20">
            <TestRunPanel workflow={workflow} dirty={dirty} canRun={canCreate} />
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export function VoiceWorkflowPage() {
  const { data, isLoading, error, refetch } = useWorkflows();
  const canCreate = useCan("voice:create");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [creating, setCreating] = React.useState(false);
  const items = React.useMemo(() => data?.items ?? [], [data]);
  const selected = items.find((w) => w.id === selectedId) ?? items[0] ?? null;

  return (
    <VoicePage
      title="AI Workflow Automation"
      icon="Workflow"
      description="Use business rules to trigger CRM actions, notifications and integrations during calls."
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={() => setCreating(true)}>
            New workflow
          </Button>
        )
      }
    >
      {error ? (
        <ErrorState error={error} onRetry={() => void refetch()} />
      ) : isLoading ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 @4xl/workspace:grid-cols-[17rem_minmax(0,1fr)]">
          <div className="grid content-start gap-3">
            {Array.from({ length: 4 }, (_, i) => (
              <Skeleton key={i} className="h-32 rounded-2xl" />
            ))}
          </div>
          <Skeleton className="h-[36rem] rounded-2xl" />
        </div>
      ) : !items.length ? (
        <EmptyCard
          icon={<WorkflowIcon />}
          title="No workflows yet"
          description="Create a workflow to let your agents search knowledge, call APIs and follow up by email or WhatsApp."
          action={
            canCreate && (
              <Button leftIcon={<Plus />} onClick={() => setCreating(true)}>
                New workflow
              </Button>
            )
          }
        />
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 @4xl/workspace:grid-cols-[17rem_minmax(0,1fr)]">
          <nav aria-label="Workflows" className="min-w-0 @4xl/workspace:sticky @4xl/workspace:top-20 @4xl/workspace:max-h-[calc(100dvh-6rem)] @4xl/workspace:overflow-y-auto">
            <ul className="grid gap-2.5">
              {items.map((w, i) => (
                <WorkflowListItem key={w.id} w={w} index={i} selected={w.id === selected?.id} onSelect={() => setSelectedId(w.id)} />
              ))}
            </ul>
          </nav>
          {selected && <WorkflowEditor workflow={selected} onDuplicated={(w) => setSelectedId(w.id)} onDeleted={() => setSelectedId(null)} />}
        </div>
      )}
      <NewWorkflowDialog open={creating} onOpenChange={setCreating} onCreated={(w) => setSelectedId(w.id)} />
    </VoicePage>
  );
}
