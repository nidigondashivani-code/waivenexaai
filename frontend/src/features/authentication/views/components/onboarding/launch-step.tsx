import * as React from "react";
import { AnimatePresence } from "framer-motion";
import * as m from "framer-motion/m";
import { Alert, Button, Progress, Spinner, cn } from "@wavenexa/ui";
import { ArrowLeft, Check, CircleAlert, PencilLine, Rocket, TriangleAlert } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { orgApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { saveActiveOrganizationId } from "@/services/auth/active-organization";
import { slugify } from "@/shared/services/utils/validation";
import type { OnboardingDraft, WizardStep } from "./draft";

type TaskId = "organization" | "region" | "workspace" | "dashboard";
type TaskState = "pending" | "running" | "done" | "warning" | "error";

const TASKS: { id: TaskId; label: string }[] = [
  { id: "organization", label: "Creating your organization" },
  { id: "region", label: "Applying regional settings" },
  { id: "workspace", label: "Provisioning your tenant workspace" },
  { id: "dashboard", label: "Preparing your dashboard" },
];

const SIZE_LABEL: Record<string, string> = {
  SIZE_1_10: "1–10 people",
  SIZE_11_50: "11–50 people",
  SIZE_51_200: "51–200 people",
  SIZE_201_1000: "201–1,000 people",
  SIZE_1001_PLUS: "1,000+ people",
};

/** Sends the user back to a step to fix something the API rejected. */
export type EditRequest = { step: WizardStep; error: { slug?: string; form?: string; workspace?: string } };

function TaskIcon({ state }: { state: TaskState }) {
  return (
    <span
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-full border transition-colors duration-300",
        state === "done" && "border-success bg-success text-success-foreground",
        state === "running" && "border-primary text-primary",
        state === "warning" && "border-warning bg-warning/15 text-warning",
        state === "error" && "border-destructive bg-destructive/10 text-destructive",
        state === "pending" && "border-border text-muted-foreground",
      )}
    >
      <AnimatePresence mode="wait" initial={false}>
        <m.span key={state} initial={{ scale: 0.4, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ scale: 0.4, opacity: 0 }} transition={{ duration: 0.18 }}>
          {state === "done" ? (
            <Check className="size-3.5" strokeWidth={3} aria-hidden />
          ) : state === "running" ? (
            <Spinner size="xs" />
          ) : state === "warning" ? (
            <TriangleAlert className="size-3" aria-hidden />
          ) : state === "error" ? (
            <CircleAlert className="size-3.5" aria-hidden />
          ) : (
            <span className="block size-1.5 rounded-full bg-current" />
          )}
        </m.span>
      </AnimatePresence>
    </span>
  );
}

/**
 * Step 4: review, then create the tenant. Runs the API calls in order and shows each one live.
 * Anything already created (recorded in the draft) is skipped, so "Try again" is always safe.
 */
export function LaunchStep({
  draft,
  onCreated,
  onEdit,
  onBack,
  onLaunched,
  reload,
}: {
  draft: OnboardingDraft;
  onCreated: (created: OnboardingDraft["created"]) => void;
  onEdit: (request: EditRequest) => void;
  onBack: () => void;
  onLaunched: () => void;
  reload: () => Promise<unknown>;
}) {
  const [states, setStates] = React.useState<Record<TaskId, TaskState>>({ organization: "pending", region: "pending", workspace: "pending", dashboard: "pending" });
  const [running, setRunning] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [launched, setLaunched] = React.useState(false);
  const status = (id: TaskId, state: TaskState) => setStates((s) => ({ ...s, [id]: state }));

  const { organization, region, workspace } = draft;
  const finished = Object.values(states).filter((s) => s === "done" || s === "warning").length;

  async function launch() {
    setRunning(true);
    setError(null);
    const created = { ...draft.created };
    let task: TaskId = "organization";
    try {
      // 1. Organization (the tenant).
      status("organization", "running");
      if (!created.organizationId) {
        const org = await orgApi.create({ name: organization.name, slug: organization.slug, size: organization.size || undefined, industry: organization.industry || undefined });
        created.organizationId = org.id;
        onCreated(created);
      }
      status("organization", "done");

      // 2. Regional settings. Not fatal: defaults apply and Settings can change them.
      task = "region";
      status("region", "running");
      if (!created.regionApplied) {
        try {
          await orgApi.updateLocalization(created.organizationId, {
            ...(region.country ? { country: region.country } : {}),
            timezone: region.timezone,
            currency: region.currency,
            defaultLanguage: region.language,
            languages: [region.language],
          });
          created.regionApplied = true;
          onCreated(created);
          status("region", "done");
        } catch {
          status("region", "warning");
        }
      } else status("region", "done");

      // 3. First workspace inside the tenant.
      task = "workspace";
      status("workspace", "running");
      if (!created.workspaceId) {
        const ws = await orgApi.createWorkspace(created.organizationId, { name: workspace.name, slug: slugify(workspace.name) });
        created.workspaceId = ws.id;
        onCreated(created);
      }
      status("workspace", "done");

      // 4. Load the new membership so the dashboard opens on the new organization.
      task = "dashboard";
      status("dashboard", "running");
      saveActiveOrganizationId(created.organizationId);
      await reload();
      status("dashboard", "done");
      setLaunched(true);
      setTimeout(onLaunched, 900);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      status(task, "error");
      setRunning(false);
      if (task === "organization" && (apiErr?.code === "SLUG_TAKEN" || apiErr?.status === 409)) {
        return onEdit({ step: 1, error: { slug: "This URL is taken. Try another." } });
      }
      if (task === "organization" && apiErr?.status === 400) {
        return onEdit({ step: 1, error: { form: apiErr.messages.join(" ") } });
      }
      if (task === "workspace" && apiErr?.status === 409) {
        return onEdit({ step: 3, error: { workspace: "A workspace with this name already exists." } });
      }
      setError(apiErr?.message ?? "Something went wrong. Please try again.");
    }
  }

  const summary = [
    { label: "Organization", value: organization.name, detail: `${organization.slug}.wavenexa.ai`, step: 1 as const },
    {
      label: "Profile",
      value: [SIZE_LABEL[organization.size], organization.industry].filter(Boolean).join(" · ") || "Not specified",
      step: 1 as const,
    },
    { label: "Region", value: [region.country, region.timezone, region.currency].filter(Boolean).join(" · "), detail: `Language: ${region.language}`, step: 2 as const },
    { label: "Workspace", value: workspace.name, detail: `${organization.slug}/${slugify(workspace.name)}`, step: 3 as const },
  ];

  const started = running || launched || Object.values(states).some((s) => s !== "pending");

  return (
    <>
      <AuthHeading
        icon={<Rocket />}
        kicker="Ready for launch"
        title={launched ? "You're all" : "Review and"}
        highlight={launched ? "set." : "launch."}
        description={
          launched
            ? "Your workspace is live. Opening your dashboard…"
            : "We'll create your organization and its first workspace. Everything here can be changed later."
        }
      />

      {!started ? (
        <dl className="mb-6 divide-y divide-border rounded-2xl border border-border">
          {summary.map((row) => (
            <div key={row.label} className="flex items-start gap-4 px-4 py-3">
              <dt className="w-28 shrink-0 pt-0.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{row.label}</dt>
              <dd className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{row.value}</div>
                {row.detail && <div className="truncate font-mono text-2xs text-muted-foreground">{row.detail}</div>}
              </dd>
              <button
                type="button"
                onClick={() => onEdit({ step: row.step, error: {} })}
                className="rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                aria-label={`Edit ${row.label.toLowerCase()}`}
              >
                <PencilLine className="size-4" />
              </button>
            </div>
          ))}
        </dl>
      ) : (
        <div className="mb-6 grid gap-4">
          <Progress value={(finished / TASKS.length) * 100} aria-label="Workspace setup progress" />
          <ol className="grid gap-3" aria-live="polite">
            {TASKS.map((t) => (
              <li key={t.id} className="flex items-center gap-3 text-sm">
                <TaskIcon state={states[t.id]} />
                <span className={cn("font-medium", states[t.id] === "pending" ? "text-muted-foreground" : "text-foreground")}>{t.label}</span>
                <span className="sr-only">
                  {states[t.id] === "done" ? "done" : states[t.id] === "running" ? "in progress" : states[t.id] === "warning" ? "skipped, defaults used" : states[t.id] === "error" ? "failed" : "waiting"}
                </span>
                {states[t.id] === "warning" && <span className="ml-auto text-xs text-muted-foreground">Defaults used</span>}
              </li>
            ))}
          </ol>
        </div>
      )}

      {error && (
        <Alert variant="destructive" title="Setup paused" className="mb-5">
          {error} Nothing already created will be duplicated when you try again.
        </Alert>
      )}

      {!launched && (
        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button type="button" variant="ghost" size="lg" leftIcon={<ArrowLeft />} onClick={onBack} disabled={running}>
            Back
          </Button>
          <Button type="button" size="lg" className="sm:flex-1" loading={running} rightIcon={<Rocket />} onClick={launch}>
            {error ? "Try again" : "Create workspace"}
          </Button>
        </div>
      )}
    </>
  );
}
