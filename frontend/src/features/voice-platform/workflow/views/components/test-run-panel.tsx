import * as React from "react";
import { Button, Card, Textarea, cn } from "@wavenexa/ui";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { CheckCircle2, Info, MinusCircle, Play, Timer, Volume2, XCircle } from "lucide-react";
import { DemoPill, formatLatency, type VoiceWorkflow, type WorkflowRunTrace } from "@/features/voice-platform/shared";
import { useWorkflowMutations } from "@/features/voice-platform/workflow/services/api";
import { SIMULATED_STEP_TYPES, STEP_ICONS } from "./step-meta";

const SAMPLES = ["I'd like to book an appointment for tomorrow morning", "Where is my order? It was supposed to arrive yesterday", "How much does the Business plan cost?", "I want to pay my overdue invoice"];

const STATUS = {
  ok: { icon: CheckCircle2, className: "text-success" },
  skipped: { icon: MinusCircle, className: "text-muted-foreground" },
  error: { icon: XCircle, className: "text-destructive" },
} as const;

/** Run the saved workflow on a sample utterance and watch the trace step by step. */
export function TestRunPanel({ workflow, dirty, canRun }: { workflow: VoiceWorkflow; dirty: boolean; canRun: boolean }) {
  const reduce = useReducedMotion();
  const { test } = useWorkflowMutations();
  const [input, setInput] = React.useState(SAMPLES[0]!);
  const [trace, setTrace] = React.useState<WorkflowRunTrace | null>(null);
  const [shown, setShown] = React.useState(0);

  React.useEffect(() => {
    setTrace(null);
    setShown(0);
  }, [workflow.id]);

  // Reveal the trace one step at a time.
  React.useEffect(() => {
    if (!trace || shown >= trace.steps.length) return;
    const t = setTimeout(() => setShown((n) => n + 1), reduce ? 0 : 160);
    return () => clearTimeout(t);
  }, [trace, shown, reduce]);

  const run = () =>
    test.mutate(
      { id: workflow.id, input: input.trim() },
      {
        onSuccess: (t) => {
          setShown(0);
          setTrace(t);
        },
      },
    );
  const done = !!trace && shown >= trace.steps.length;
  const errors = trace?.steps.filter((s) => s.status === "error").length ?? 0;

  return (
    <Card className="gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">Test run</h3>
          <p className="text-sm text-muted-foreground">Send a caller utterance through the pipeline. Integrations are simulated.</p>
        </div>
        <DemoPill />
      </div>
      <form
        className="grid grid-cols-1 gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          run();
        }}
      >
        <Textarea value={input} onChange={(e) => setInput(e.target.value)} rows={2} maxLength={500} aria-label="Caller says" placeholder="What the caller says…" />
        <div className="flex flex-wrap gap-1.5">
          {SAMPLES.map((s) => (
            <button key={s} type="button" onClick={() => setInput(s)} className={cn("max-w-full whitespace-normal text-left rounded-full border px-2.5 py-1 text-2xs font-medium transition-colors", input === s ? "border-primary/40 bg-primary/5 text-primary" : "border-border text-muted-foreground hover:text-foreground")}>
              {s}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          {dirty ? (
            <span className="inline-flex items-center gap-1.5 text-xs text-warning-700 dark:text-warning">
              <Info className="size-3.5" aria-hidden /> Runs the last saved version.
            </span>
          ) : (
            <span />
          )}
          <Button type="submit" size="sm" leftIcon={<Play className="fill-current" />} loading={test.isPending} disabled={!canRun || !input.trim()}>
            Run test
          </Button>
        </div>
      </form>

      <AnimatePresence mode="wait">
        {trace && (
          <motion.div key={`${trace.workflowId}-${trace.input}-${trace.totalMs}`} initial={reduce ? false : { opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="grid grid-cols-1 gap-3" aria-live="polite">
            <ol className="grid grid-cols-1 gap-1.5">
              {trace.steps.slice(0, shown).map((s) => {
                const St = STATUS[s.status];
                const Icon = STEP_ICONS[s.type];
                return (
                  <motion.li
                    key={s.stepId}
                    initial={reduce ? false : { opacity: 0, x: -6 }}
                    animate={{ opacity: 1, x: 0 }}
                    className={cn("flex min-w-0 items-start gap-2.5 rounded-xl border p-2.5", s.status === "error" ? "border-destructive/30 bg-destructive/5" : s.status === "skipped" ? "border-dashed border-border opacity-70" : "border-border bg-card")}
                  >
                    <St.icon className={cn("mt-0.5 size-4 shrink-0", St.className)} aria-label={s.status} />
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                        <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                        <span className="truncate text-sm font-semibold">{s.label}</span>
                        {SIMULATED_STEP_TYPES.includes(s.type) && s.status === "ok" && <DemoPill />}
                      </div>
                      <p className="break-words text-xs text-muted-foreground">{s.detail}</p>
                    </div>
                    <span className="shrink-0 text-xs font-semibold tabular-nums text-muted-foreground">{s.status === "skipped" ? "—" : formatLatency(s.durationMs)}</span>
                  </motion.li>
                );
              })}
            </ol>
            {done && (
              <motion.div initial={reduce ? false : { opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="grid grid-cols-1 gap-2 rounded-2xl border border-primary/20 bg-primary/5 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className={cn("inline-flex items-center gap-1.5 font-semibold", errors ? "text-destructive" : "text-success-700 dark:text-success")}>
                    {errors ? <XCircle className="size-3.5" aria-hidden /> : <CheckCircle2 className="size-3.5" aria-hidden />}
                    {errors ? `${errors} step failed` : "All steps passed"}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold tabular-nums text-foreground">
                    <Timer className="size-3.5" aria-hidden /> Total {formatLatency(trace.totalMs)}
                  </span>
                </div>
                <div className="flex items-start gap-2">
                  <Volume2 className="mt-0.5 size-4 shrink-0 text-primary" aria-hidden />
                  <p className="min-w-0 flex-1 text-sm">{trace.output}</p>
                </div>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </Card>
  );
}
