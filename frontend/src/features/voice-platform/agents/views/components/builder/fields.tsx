import * as React from "react";
import { Switch, cn } from "@wavenexa/ui";
import type { AgentForm, FormErrors } from "./form";

export interface StepProps {
  form: AgentForm;
  set: (patch: Partial<AgentForm>) => void;
  errors: FormErrors;
  agentId?: string;
  /** The agent's department: voices and knowledge added here belong to it too. */
  sector: { id: string; name: string } | null;
}

/** Titled group inside a step. */
export function FieldGroup({ title, description, action, children, className }: { title: string; description?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("grid gap-3", className)}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-bold">{title}</h3>
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** A labelled switch with an explanation (memory, language and knowledge options). */
export function SwitchRow({
  icon,
  title,
  description,
  checked,
  onChange,
  disabled,
}: {
  icon?: React.ReactNode;
  title: string;
  description: React.ReactNode;
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const id = React.useId();
  return (
    <div className={cn("flex items-start gap-3 rounded-xl border p-3.5 transition-colors", checked ? "border-primary/40 bg-primary/5" : "border-border bg-card")}>
      {icon && <span className={cn("mt-0.5 grid size-8 shrink-0 place-items-center rounded-lg [&_svg]:size-4", checked ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>{icon}</span>}
      <div className="min-w-0 flex-1">
        <label htmlFor={id} className="block cursor-pointer text-sm font-semibold">
          {title}
        </label>
        <p id={`${id}-d`} className="text-xs text-muted-foreground">
          {description}
        </p>
      </div>
      <Switch id={id} checked={checked} onCheckedChange={onChange} disabled={disabled} aria-describedby={`${id}-d`} className="mt-1" />
    </div>
  );
}

export const FieldError = ({ children, id }: { children?: React.ReactNode; id?: string }) =>
  children ? (
    <p id={id} role="alert" className="text-xs font-medium text-destructive">
      {children}
    </p>
  ) : null;
