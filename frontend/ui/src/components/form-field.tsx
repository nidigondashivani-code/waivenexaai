"use client";

import * as React from "react";
import { AlertCircle } from "lucide-react";
import { cn } from "../lib/utils";
import { Label } from "./label";

export interface FormFieldProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: React.ReactNode;
  /** Helper text shown under the control. */
  description?: React.ReactNode;
  /** Error message; marks the control invalid. */
  error?: React.ReactNode;
  renderError?: (id: string, error: React.ReactNode) => React.ReactNode;
  required?: boolean;
  /** Override the generated id passed to the control. */
  htmlFor?: string;
  /** Rendered right of the label (e.g. "Forgot password?"). */
  labelAction?: React.ReactNode;
  children: React.ReactElement<Record<string, unknown>>;
}

/**
 * Layout wrapper: label + control + description/error, with ids and aria wired up.
 * Presentational only — validation lives in the app.
 */
export function FormField({ label, description, error, renderError, required, htmlFor, labelAction, className, children, ...props }: FormFieldProps) {
  const generatedId = React.useId();
  const id = htmlFor ?? (children.props.id as string | undefined) ?? generatedId;
  const descriptionId = `${id}-description`;
  const errorId = `${id}-error`;
  const describedBy = [description && descriptionId, error && errorId].filter(Boolean).join(" ") || undefined;

  return (
    <div className={cn("group grid min-w-0 grid-cols-1 gap-2 [overflow-wrap:anywhere]", className)} data-invalid={!!error || undefined} {...props}>
      {(label || labelAction) && (
        <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
          {label && (
            <Label htmlFor={id} required={required}>
              {label}
            </Label>
          )}
          {labelAction}
        </div>
      )}
      {React.cloneElement(children, {
        id,
        "aria-describedby": describedBy,
        "aria-invalid": error ? true : undefined,
        "aria-required": required || undefined,
      })}
      {description && !error && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
      {renderError ? renderError(errorId, error) : error && (
        <p id={errorId} role="alert" className="flex items-center gap-1.5 text-xs font-medium text-destructive animate-in fade-in-0 slide-in-from-top-1">
          <AlertCircle className="size-3.5 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}
