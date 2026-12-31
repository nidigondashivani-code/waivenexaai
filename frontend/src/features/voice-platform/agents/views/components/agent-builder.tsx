import { useAuth } from "@/controllers/providers/auth-provider";
import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import { useQueryClient } from "@tanstack/react-query";
import { profileOptions } from "@/features/voice-platform/shared/views/components/pickers";
import { useVoiceApi } from "@/features/voice-platform/shared/services/api";
import * as React from "react";
import { usePathname, useRouter, useSearchParams, Link, dynamic } from "@/shared/controllers/router";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Alert, Badge, Button, Card, Progress, toast } from "@wavenexa/ui";
import { ArrowLeft, ArrowRight, Check, Save } from "lucide-react";
import { PanelSkeleton } from "@/shared/views/components/lazy";
import { routes } from "@/config/routes";
import { ErrorState, PageSkeleton } from "@/shared/views/components/states";
import { useCan } from "@/shared/services/hooks/use-organization";
import type { ApiError } from "@/services/api/client";
import { AGENT_TEMPLATES, AgentAvatarTile, AgentStatusBadge, VoicePage, type AgentTemplate, type VoiceAgent, type VoiceSectors } from "@/features/voice-platform/shared";
import { useSectors } from "@/features/voice-platform/sectors/services/api";
import { useToggleEnabled } from "@/features/voice-platform/sectors/views/components/enabled-control";
import { useAgent, useAgentMutations } from "@/features/voice-platform/agents/services/api";
import { BUILDER_STEPS } from "@/features/voice-platform/agents/models/constants";
import { fromAgent, isDirty, newForm, sliceOf, validateStep, type AgentForm, type FormErrors } from "./builder/form";
import { CompactStepper, VerticalStepper } from "./builder/stepper";
import { BasicsStep } from "./builder/step-basics";

// Only one step renders at a time: step 1 (where every new agent starts) is eager, the other nine
// are code-split and downloaded when the user reaches them.
const stepLoading = () => <PanelSkeleton rows={6} label="Loading step" />;
const VoiceStep = dynamic(() => import("./builder/steps-identity").then((m) => m.VoiceStep), { loading: stepLoading });
const PersonalityStep = dynamic(() => import("./builder/steps-identity").then((m) => m.PersonalityStep), { loading: stepLoading });
const LanguageStep = dynamic(() => import("./builder/steps-identity").then((m) => m.LanguageStep), { loading: stepLoading });
const KnowledgeStep = dynamic(() => import("./builder/steps-behavior").then((m) => m.KnowledgeStep), { loading: stepLoading });
const MemoryStep = dynamic(() => import("./builder/steps-behavior").then((m) => m.MemoryStep), { loading: stepLoading });
const WorkflowStep = dynamic(() => import("./builder/steps-behavior").then((m) => m.WorkflowStep), { loading: stepLoading });
const DeploymentStep = dynamic(() => import("./builder/steps-behavior").then((m) => m.DeploymentStep), { loading: stepLoading });
const TestingStep = dynamic(() => import("./builder/step-testing").then((m) => m.TestingStep), { loading: stepLoading });
const PublishStep = dynamic(() => import("./builder/step-publish").then((m) => m.PublishStep), { loading: stepLoading });

const validTemplate = (t: string | null): AgentTemplate => (AGENT_TEMPLATES.some((x) => x.value === t) ? (t as AgentTemplate) : "custom");

/** API field paths ("deployment.phoneNumber", "workflow.transferRules.0.when") → builder error keys. */
function fieldErrors(e: ApiError): FormErrors {
  const out: FormErrors = {};
  for (const [path, msgs] of Object.entries(e.details ?? {})) {
    if (!Array.isArray(msgs)) continue;
    const rule = /^workflow\.transferRules\.(\d+)\.(\w+)$/.exec(path);
    const key = rule ? `rule.${rule[1]}.${rule[2]}` : path === "workflow.escalation.target" ? "escalationTarget" : path.split(".").pop()!;
    out[key] = e.message || String(msgs[0]);
  }
  return out;
}

/**
 * The 10-step voice agent builder (`/voice/agents/new` and `/voice/agents/:id?step=n`). Each Next
 * validates and saves the step; the first Next on /new creates the draft.
 */
export function AgentBuilderPage({ agentId }: { agentId?: string }) {
  const { data: agent, isLoading, error, refetch } = useAgent(agentId);
  const canCreate = useCan("voice:create");
  // A new agent starts in the department it was opened from, or the person's own.
  const sectors = useSectors();

  if ((agentId && isLoading) || (!agentId && sectors.isLoading)) {
    return (
      <VoicePage title="Voice agent" icon="Bot">
        <PageSkeleton cards={2} />
      </VoicePage>
    );
  }
  if (!agentId && sectors.isError && !sectors.data) {
    return <VoicePage title="Voice agent" icon="Bot"><ErrorState error={sectors.error} onRetry={() => void sectors.refetch()} /></VoicePage>;
  }
  if (agentId && ((error && !transient(error)) || !agent)) {
    return (
      <VoicePage title="Voice agent" icon="Bot">
        <ErrorState error={error} onRetry={() => void refetch()} />
      </VoicePage>
    );
  }
  return <>
    {error && agent && <StaleNotice retry={() => refetch({ cancelRefetch: false })} />}
    <Builder key={agent?.id ?? "new"} agent={agent} canEdit={canCreate && agent?.canEdit !== false} sectors={sectors.data} />
  </>;;
}

function Builder({ agent, canEdit, sectors }: { agent: VoiceAgent | undefined; canEdit: boolean; sectors: VoiceSectors | undefined }) {
  const reduce = useReducedMotion();
  const client = useQueryClient();
  const voice = useVoiceApi();
  const { user } = useAuth();
  const writing = React.useRef(false);
  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  const [opening, setOpening] = React.useState(false);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const topRef = React.useRef<HTMLDivElement>(null);

  const [form, setForm] = React.useState<AgentForm>(() => {
    if (agent) return fromAgent(agent);
    const requested = params.get("department");
    const department = sectors?.items.some((s) => s.id === requested) ? requested : (sectors?.defaultSectorId ?? null);
    return newForm(validTemplate(params.get("template")), department);
  });
  const toggle = useToggleEnabled("agents");
  const [saved, setSaved] = React.useState<AgentForm | null>(() => (agent ? fromAgent(agent) : null));
  const [errors, setErrors] = React.useState<FormErrors>({});
  const [reachedLocal, setReachedLocal] = React.useState(agent?.wizardStep ?? 1);

  const reached = agent ? Math.max(agent.wizardStep, reachedLocal, agent.status === "PUBLISHED" || agent.status === "PAUSED" ? 10 : 1) : 1;
  const requested = Number(params.get("step"));
  const step = agent ? Math.min(Math.max(1, Number.isInteger(requested) && requested > 0 ? requested : agent.wizardStep), reached, 10) : 1;
  const meta = BUILDER_STEPS[step - 1]!;
  const dirty = agent ? isDirty(form, saved, step) : true;

  // Only the edited step lives in the current authenticated QueryClient. No disk storage.
  const draftKey = React.useMemo(() => [voice.organizationId, "unsaved-agent", user?.id, agent?.id ?? "new",
    agent?.updatedAt, step, params.get("department"), params.get("template")], [voice.organizationId, user?.id, agent?.id, agent?.updatedAt, step, params]);
  const canRecover = canEdit && !!user && step <= 7;
  const [recovered, setRecovered] = React.useState<Partial<AgentForm> | undefined>();
  React.useEffect(() => {
    setRecovered(canRecover ? client.getQueryData<Partial<AgentForm>>(draftKey) : undefined);
  }, [client, canRecover, draftKey]);
  const forget = () => {
    client.removeQueries({ queryKey: draftKey, exact: true });
    setRecovered(undefined);
  };

  const m = useAgentMutations({
    onError: (e) => {
      const fe = fieldErrors(e);
      if (Object.keys(fe).length) setErrors((prev) => ({ ...prev, ...fe }));
      return false;
    },
  });
  const saving = opening || m.create.isPending || m.update.isPending;

  // Keep the newest server copy of the agent (tests, status, version) without discarding edits.
  React.useEffect(() => {
    if (!agent) return;
    const next = fromAgent(agent);
    setSaved((prev) => (prev && JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
  }, [agent]);

  // Warn before leaving with unsaved edits.
  React.useEffect(() => {
    if (!dirty || !canEdit || (agent && step >= 9)) return;
    const onUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onUnload);
    return () => window.removeEventListener("beforeunload", onUnload);
  }, [dirty, canEdit, agent, step]);

  const latest = React.useRef(form);
  latest.current = form;
  const set = React.useCallback(
    (patch: Partial<AgentForm>) => {
      const next = { ...latest.current, ...patch };
      latest.current = next;
      if (canRecover) {
        setRecovered(undefined);
        if (agent && !isDirty(next, saved, step)) client.removeQueries({ queryKey: draftKey, exact: true });
        else client.setQueryData(draftKey, sliceOf(next, step));
      }
      setErrors(errs => Object.keys(errs).length ? validateStep(next, step) : errs);
      setForm(next);
    },
    [step, saved, canRecover, agent, client, draftKey],
  );

  const navigate = (n: number) => {
    setErrors({});
    router.replace(`${pathname}?step=${n}`, { scroll: false });
    const top = topRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) topRef.current?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  };

  const applySaved = (a: VoiceAgent) => {
    const f = fromAgent(a);
    setForm(f);
    setSaved(f);
    setReachedLocal((r) => Math.max(r, a.wizardStep));
  };

  /** Saves the current step; resolves to the saved agent or null on failure. */
  const saveStep = async (wizardStep?: number): Promise<VoiceAgent | null> => {
    if (writing.current) return null;
    writing.current = true;
    try {
      if (wizardStep === 2 && !agent) {
        void client.prefetchQuery(profileOptions(voice));
        void import("./builder/steps-identity").catch(() => undefined);
      }
      if (!agent) {
        const created = await m.create.mutateAsync({ ...sliceOf(form, 1), name: form.name.trim(), wizardStep });
        client.removeQueries({ queryKey: draftKey, exact: true });
        if (!mounted.current) return null;
        setRecovered(undefined);
        // Keep both controls locked until the new record route replaces this form.
        setOpening(true);
        return created;
      }
      const body = { ...(dirty ? sliceOf(form, step) : {}), ...(wizardStep ? { wizardStep } : {}) };
      if (!Object.keys(body).length) return agent;
      const updated = await m.update.mutateAsync({ id: agent.id, body });
      client.removeQueries({ queryKey: draftKey, exact: true });
      if (!mounted.current) return null;
      setRecovered(undefined);
      applySaved(updated);
      return updated;
    } catch {
      writing.current = false;
      return null;
    } finally {
      if (agent) writing.current = false;
    }
  };

  const focusFirstError = () => requestAnimationFrame(() => topRef.current?.querySelector<HTMLElement>("[aria-invalid='true'], [role='alert']")?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }));

  const next = async () => {
    if (!canEdit) return agent && navigate(Math.min(10, step + 1));
    const errs = validateStep(form, step);
    if (Object.keys(errs).length) {
      setErrors(errs);
      focusFirstError();
      return;
    }
    const result = await saveStep(Math.min(10, step + 1));
    if (!result) return focusFirstError();
    if (!agent) {
      router.replace(`${routes.voice.agent(result.id)}?step=2`);
      return;
    }
    navigate(Math.min(10, step + 1));
  };

  const saveDraft = async () => {
    if (form.name.trim().length < 2) {
      setErrors({ name: "Give the agent a name before saving." });
      if (step !== 1) navigate(1);
      return;
    }
    const result = await saveStep();
    if (!result) return focusFirstError();
    if (agent) toast.success(agent.status === "PUBLISHED" ? "Changes saved — the live agent uses them now" : "Draft saved");
    if (!agent) router.replace(`${routes.voice.agent(result.id)}?step=1`);
  };

  const goTo = async (n: number) => {
    if (saving || n === step) return;
    if (agent && canEdit && dirty && step <= 8) {
      const result = await saveStep();
      if (!result) return;
    }
    navigate(n);
  };

  const back = () => (step === 1 ? router.push(routes.voice.agents) : void goTo(step - 1));

  const department = sectors?.items.find((s) => s.id === form.departmentId) ?? (agent?.department?.id === form.departmentId ? agent?.department : null);
  const stepProps = { form, set, errors, agentId: agent?.id, sector: department ? { id: department.id, name: department.name } : null };
  const unassigned = !agent && !!sectors && !sectors.everySector && !sectors.items.length;
  const content = (() => {
    switch (step) {
      case 1:
        return <BasicsStep {...stepProps} />;
      case 2:
        return <VoiceStep {...stepProps} />;
      case 3:
        return <PersonalityStep {...stepProps} />;
      case 4:
        return <LanguageStep {...stepProps} />;
      case 5:
        return <KnowledgeStep {...stepProps} />;
      case 6:
        return <MemoryStep {...stepProps} />;
      case 7:
        return <WorkflowStep {...stepProps} />;
      case 8:
        return <DeploymentStep {...stepProps} />;
      case 9:
        return agent ? <TestingStep agent={agent} canEdit={canEdit} /> : null;
      default:
        return agent ? <PublishStep agent={agent} canEdit={canEdit} goTo={(n) => void goTo(n)} /> : null;
    }
  })();

  return (
    <VoicePage
      title={agent ? agent.name : "New voice agent"}
      icon="Bot"
      permission={agent ? "voice:read" : "voice:create"}
      description={agent ? agent.description || agent.role : "Build an AI voice employee in ten guided steps. Your progress is saved at every step."}
      actions={
        <Button asChild variant="outline" leftIcon={<ArrowLeft />}>
          <Link href={routes.voice.agents}>All agents</Link>
        </Button>
      }
    >
      {canRecover && recovered && (
        <Alert variant="info" title="Unsaved edits are available for this step">
          <Button size="sm" type="button" onClick={() => set(recovered)}>Restore edits</Button>
          <Button size="sm" type="button" variant="ghost" onClick={forget}>Discard</Button>
        </Alert>
      )}
      {unassigned && (
        <Alert variant="warning" title="You are not assigned to a department yet">
          Ask your organization owner to assign you to one. Agents are always created for a department.
        </Alert>
      )}
      {agent?.enabled === false && (
        <Alert variant="warning" title="This agent is disabled">
          <p>{sectors?.everySector ? "It doesn't answer on any channel and can't be published." : "The organization owner switched it off. It doesn't answer on any channel and can't be published."}</p>
          {sectors?.everySector && (
            <Button size="sm" variant="outline" className="mt-2" loading={toggle.pending} onClick={() => toggle.toggle(agent)}>
              Enable agent
            </Button>
          )}
        </Alert>
      )}
      {agent?.canEdit === false && (
        <Alert variant="info" title="View only">
          This agent is shared with the whole organization. Only its creator or an organization owner can change it. Duplicate it to make your own.
        </Alert>
      )}
      <div ref={topRef} className="grid scroll-mt-24 grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
        <aside className="hidden lg:sticky lg:top-24 lg:block">
          <Card padding="sm" className="gap-4">
            {agent ? (
              <div className="flex items-center gap-3 border-b border-border pb-3">
                <AgentAvatarTile avatar={agent.avatar} name={agent.name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold">{agent.name}</p>
                  <div className="flex items-center gap-1.5">
                    <AgentStatusBadge status={agent.status} />
                    <span className="text-2xs text-muted-foreground">v{agent.version}</span>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid gap-1 border-b border-border pb-3">
                <p className="text-sm font-semibold">New agent</p>
                <p className="text-xs text-muted-foreground">The draft is created after step 1.</p>
              </div>
            )}
            <VerticalStepper current={step} reached={reached} onSelect={(n) => void goTo(n)} disabled={saving} />
          </Card>
        </aside>

        <Card className="min-w-0 gap-0" padding="none">
          <div className="border-b border-border px-4 py-4 sm:px-6">
            <div className="lg:hidden">
              <CompactStepper current={step} reached={reached} onSelect={(n) => void goTo(n)} disabled={saving} />
            </div>
            <div className="hidden items-start justify-between gap-4 lg:flex">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-primary">Step {step} of 10</p>
                <h2 className="text-xl font-bold tracking-tight">{meta.title}</h2>
                <p className="text-sm text-muted-foreground">{meta.description}</p>
              </div>
              {agent && step <= 8 && canEdit && (
                <Badge variant={dirty ? "warning" : "success"} size="md" className="shrink-0">
                  {dirty ? "Unsaved changes" : (
                    <>
                      <Check aria-hidden /> Saved
                    </>
                  )}
                </Badge>
              )}
            </div>
            <Progress value={step * 10} className="mt-4 hidden h-1.5 lg:block" aria-label="Builder progress" />
          </div>

          <div className="px-4 py-5 sm:px-6 sm:py-6">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={step}
                initial={reduce ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={reduce ? undefined : { opacity: 0, x: -16 }}
                transition={{ duration: 0.1, ease: [0.2, 0, 0, 1] }}
              >
                <fieldset disabled={saving || (!canEdit && step <= 8)} className="min-w-0">
                  <legend className="sr-only">{meta.title}</legend>
                  {content}
                </fieldset>
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-2 rounded-b-2xl border-t border-border bg-card/95 px-4 py-3 backdrop-blur sm:px-6">
            <span className="sr-only" role="status">{opening ? "Opening draft" : saving ? "Saving agent" : ""}</span>
            <Button type="button" variant="ghost" leftIcon={<ArrowLeft />} onClick={back} disabled={saving}>
              {step === 1 ? "Cancel" : "Back"}
            </Button>
            <div className="flex flex-wrap items-center gap-2">
              {canEdit && step <= 8 && (
                <Button type="button" variant="outline" leftIcon={<Save />} onClick={() => void saveDraft()} disabled={saving || unassigned || (!!agent && !dirty)} loading={saving && !m.create.isPending && !m.update.variables?.body.wizardStep}>
                  <span className="hidden sm:inline">{agent?.status === "PUBLISHED" ? "Save changes" : "Save draft"}</span>
                  <span className="sm:hidden">Save</span>
                </Button>
              )}
              {step < 10 && (
                <Button type="button" rightIcon={<ArrowRight />} onClick={() => void next()} loading={saving && (!!m.create.isPending || !!m.update.variables?.body.wizardStep)} disabled={saving || unassigned}>
                  {opening ? "Opening draft..." : m.create.isPending ? "Creating draft..." : step === 9 ? "Review & publish" : step === 1 && !agent ? "Create draft" : "Next"}
                </Button>
              )}
            </div>
          </div>
        </Card>
      </div>
    </VoicePage>
  );
}
