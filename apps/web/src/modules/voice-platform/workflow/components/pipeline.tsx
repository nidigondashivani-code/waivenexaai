import * as React from "react";
import {
  Button,
  Input,
  Label,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Switch,
  cn,
} from "@wavenexa/ui-components";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowDown, ChevronDown, ChevronUp, Lock, Plus, Settings2, Trash2 } from "lucide-react";
import { DemoPill, type WorkflowStep } from "@/modules/voice-platform/shared";
import { SIMULATED_STEP_TYPES, STEP_ICONS, stepDescription } from "./step-meta";

type Value = string | number | boolean;
const summary = (config: WorkflowStep["config"]) =>
  Object.entries(config)
    .slice(0, 3)
    .map(([k, v]) => `${k}: ${String(v)}`)
    .join(" · ");

function Connector({ active, index }: { active: boolean; index: number }) {
  const reduce = useReducedMotion();
  return (
    <div className="relative mx-auto flex h-7 w-6 justify-center" aria-hidden>
      <div className={cn("h-full w-px", active ? "bg-primary/40" : "bg-border")} />
      {active && !reduce && (
        <motion.span
          className="absolute top-0 size-1.5 rounded-full bg-primary"
          animate={{ y: [0, 22], opacity: [0, 1, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, delay: index * 0.15, ease: "easeInOut" }}
        />
      )}
      <ArrowDown className={cn("absolute -bottom-1 size-3", active ? "text-primary/60" : "text-muted-foreground/50")} />
    </div>
  );
}

/** The vertical pipeline editor: enable, configure and reorder steps. */
export function Pipeline({ steps, onChange, readOnly }: { steps: WorkflowStep[]; onChange: (steps: WorkflowStep[]) => void; readOnly?: boolean }) {
  const reduce = useReducedMotion();
  const [editing, setEditing] = React.useState<WorkflowStep | null>(null);
  const last = steps.length - 1;
  const update = (id: string, patch: Partial<WorkflowStep>) => onChange(steps.map((s) => (s.id === id ? { ...s, ...patch } : s)));
  const move = (i: number, dir: -1 | 1) => {
    const next = [...steps];
    [next[i], next[i + dir]] = [next[i + dir]!, next[i]!];
    onChange(next);
  };

  return (
    <>
      <ol className="grid grid-cols-[minmax(0,1fr)]" aria-label="Workflow steps">
        {steps.map((s, i) => {
          const Icon = STEP_ICONS[s.type];
          const locked = i === 0 || i === last;
          const simulated = SIMULATED_STEP_TYPES.includes(s.type);
          return (
            <motion.li key={s.id} layout={!reduce} initial={reduce ? false : { opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.25, delay: i * 0.03 }}>
              {i > 0 && <Connector active={s.enabled && steps[i - 1]!.enabled} index={i} />}
              <div
                className={cn(
                  "flex min-w-0 flex-wrap items-center gap-3 rounded-2xl border bg-card p-3 shadow-xs transition-all duration-200 sm:flex-nowrap",
                  s.enabled ? "border-border hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-md" : "border-dashed border-border bg-muted/30 opacity-70",
                )}
              >
                <span
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-xl transition-colors",
                    s.enabled ? (locked ? "bg-primary text-primary-foreground shadow-glow" : "bg-primary-soft text-primary-soft-foreground") : "bg-muted text-muted-foreground",
                  )}
                  aria-hidden
                >
                  <Icon className="size-5" />
                </span>
                <div className="min-w-0 flex-1 basis-40">
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                    <span className="text-2xs font-bold tabular-nums text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
                    <span className="truncate text-sm font-semibold">{s.label}</span>
                    {simulated && <DemoPill />}
                    {locked && <Lock className="size-3 text-muted-foreground" aria-label="Always on" />}
                  </div>
                  <p className="truncate text-xs text-muted-foreground" title={summary(s.config) || stepDescription(s.type)}>
                    {summary(s.config) || stepDescription(s.type)}
                  </p>
                </div>
                <div className="ml-auto flex shrink-0 items-center gap-1">
                  {!readOnly && !locked && (
                    <>
                      <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.label} up`} disabled={i <= 1} onClick={() => move(i, -1)}>
                        <ChevronUp />
                      </Button>
                      <Button variant="ghost" size="icon-sm" aria-label={`Move ${s.label} down`} disabled={i >= last - 1} onClick={() => move(i, 1)}>
                        <ChevronDown />
                      </Button>
                    </>
                  )}
                  <Button variant="ghost" size="icon-sm" aria-label={`Configure ${s.label}`} onClick={() => setEditing(s)}>
                    <Settings2 />
                  </Button>
                  <Switch
                    checked={s.enabled}
                    disabled={readOnly || locked}
                    onCheckedChange={(v) => update(s.id, { enabled: v })}
                    aria-label={`${s.enabled ? "Disable" : "Enable"} ${s.label}`}
                    className="ml-1"
                  />
                </div>
              </div>
            </motion.li>
          );
        })}
      </ol>
      <StepConfigSheet
        step={editing}
        readOnly={readOnly}
        onClose={() => setEditing(null)}
        onSave={(patch) => {
          if (editing) update(editing.id, patch);
          setEditing(null);
        }}
      />
    </>
  );
}

type Kind = "text" | "number" | "boolean";
interface Row {
  id: number;
  key: string;
  kind: Kind;
  value: string;
}
const kindOf = (v: Value): Kind => (typeof v === "number" ? "number" : typeof v === "boolean" ? "boolean" : "text");
const KEY_RE = /^[A-Za-z][\w.-]{0,39}$/;

/** Key / value editor for one step's configuration. Numbers and booleans keep their type. */
function StepConfigSheet({ step, onClose, onSave, readOnly }: { step: WorkflowStep | null; onClose: () => void; onSave: (patch: Partial<WorkflowStep>) => void; readOnly?: boolean }) {
  const [label, setLabel] = React.useState("");
  const [rows, setRows] = React.useState<Row[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const seq = React.useRef(0);

  React.useEffect(() => {
    if (!step) return;
    setLabel(step.label);
    setRows(Object.entries(step.config).map(([key, v]) => ({ id: seq.current++, key, kind: kindOf(v), value: String(v) })));
    setError(null);
  }, [step]);

  const set = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const save = () => {
    const config: WorkflowStep["config"] = {};
    for (const r of rows) {
      const key = r.key.trim();
      if (!key) continue;
      if (!KEY_RE.test(key)) return setError(`"${key}" isn't a valid key: start with a letter, use letters, numbers, dots, dashes or underscores.`);
      if (key in config) return setError(`"${key}" is listed twice.`);
      if (r.kind === "number") {
        const n = Number(r.value);
        if (r.value.trim() === "" || !Number.isFinite(n)) return setError(`"${key}" must be a number.`);
        config[key] = n;
      } else if (r.kind === "boolean") config[key] = r.value === "true";
      else config[key] = r.value;
    }
    onSave({ label: label.trim() || step!.label, config });
  };

  const Icon = step ? STEP_ICONS[step.type] : Settings2;
  return (
    <Sheet open={!!step} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-md">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex items-center gap-2">
            <Icon className="size-4 text-primary" aria-hidden /> Configure {step?.label}
          </SheetTitle>
          <SheetDescription>
            {step ? stepDescription(step.type) : ""}
            {step && SIMULATED_STEP_TYPES.includes(step.type) ? " Runs are simulated until the integration is connected." : ""}
          </SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-4 overflow-y-auto p-5 scrollbar-thin">
          <div className="grid gap-1.5">
            <Label htmlFor="wf-step-label">Label</Label>
            <Input id="wf-step-label" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} disabled={readOnly} />
          </div>
          <div className="grid gap-2">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold">Settings</span>
              {!readOnly && (
                <Button size="xs" variant="soft" leftIcon={<Plus />} onClick={() => setRows((rs) => [...rs, { id: seq.current++, key: "", kind: "text", value: "" }])}>
                  Add setting
                </Button>
              )}
            </div>
            {rows.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No settings. Add one to configure this step.</p>}
            {rows.map((r) => (
              <div key={r.id} className="grid gap-2 rounded-xl border border-border bg-muted/30 p-2.5">
                <div className="flex min-w-0 gap-2">
                  <Input value={r.key} onChange={(e) => set(r.id, { key: e.target.value })} placeholder="key" aria-label="Setting key" className="min-w-0 flex-1 font-mono text-xs" disabled={readOnly} size="sm" />
                  <Select value={r.kind} onValueChange={(k: Kind) => set(r.id, { kind: k, value: k === "boolean" ? "true" : k === "number" ? String(Number(r.value) || 0) : r.value })} disabled={readOnly}>
                    <SelectTrigger size="sm" className="w-28 shrink-0" aria-label="Value type">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text</SelectItem>
                      <SelectItem value="number">Number</SelectItem>
                      <SelectItem value="boolean">On / off</SelectItem>
                    </SelectContent>
                  </Select>
                  {!readOnly && (
                    <Button variant="ghost" size="icon-sm" aria-label={`Remove ${r.key || "setting"}`} onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))}>
                      <Trash2 />
                    </Button>
                  )}
                </div>
                {r.kind === "boolean" ? (
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Switch size="sm" checked={r.value === "true"} onCheckedChange={(v) => set(r.id, { value: String(v) })} disabled={readOnly} aria-label={`${r.key || "Setting"} value`} />
                    {r.value === "true" ? "On" : "Off"}
                  </label>
                ) : (
                  <Input
                    value={r.value}
                    onChange={(e) => set(r.id, { value: e.target.value })}
                    type={r.kind === "number" ? "number" : "text"}
                    placeholder="value"
                    aria-label={`${r.key || "Setting"} value`}
                    className="text-xs"
                    size="sm"
                    disabled={readOnly}
                    maxLength={500}
                  />
                )}
              </div>
            ))}
          </div>
          {error && (
            <p role="alert" className="rounded-lg bg-destructive/8 px-3 py-2 text-xs text-destructive">
              {error}
            </p>
          )}
        </div>
        <SheetFooter className="flex-row justify-end border-t border-border">
          <Button variant="outline" onClick={onClose}>
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly && <Button onClick={save}>Apply</Button>}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
