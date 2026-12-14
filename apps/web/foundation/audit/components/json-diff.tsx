"use client";

import * as React from "react";
import { Switch, cn } from "@wavenexa/ui-components";
import { Minus, Plus } from "lucide-react";
import { CopyButton } from "../../shared";

type Json = Record<string, unknown>;

const REDACTED = "[redacted]";

function pretty(v: unknown): string {
  if (v === undefined) return "";
  if (typeof v === "string") return v === REDACTED ? v : JSON.stringify(v);
  return JSON.stringify(v, null, 2);
}

function Value({ value, present, tone }: { value: unknown; present: boolean; tone: "old" | "new" | "same" }) {
  if (!present) return <span className="text-xs italic text-muted-foreground">—</span>;
  const text = pretty(value);
  return (
    <pre
      className={cn(
        "whitespace-pre-wrap break-all font-mono text-xs leading-relaxed",
        value === REDACTED && "italic text-muted-foreground",
        tone === "old" && "text-danger-700",
        tone === "new" && "text-success-700",
      )}
    >
      {text}
    </pre>
  );
}

/**
 * Side-by-side JSON diff: one row per field, "before" on the left and "after" on the right.
 * Changed fields are highlighted (red = removed / old value, green = added / new value).
 */
export function JsonDiff({
  oldValue,
  newValue,
  changedFields,
  className,
}: {
  oldValue: Json | null;
  newValue: Json | null;
  changedFields: string[];
  className?: string;
}) {
  const [onlyChanged, setOnlyChanged] = React.useState(true);
  const changed = React.useMemo(() => new Set(changedFields), [changedFields]);
  const keys = React.useMemo(() => {
    const all = [...new Set([...Object.keys(oldValue ?? {}), ...Object.keys(newValue ?? {})])];
    // Changed fields first (in recorded order), then the rest alphabetically.
    return [...changedFields.filter((k) => all.includes(k)), ...all.filter((k) => !changed.has(k)).sort()];
  }, [oldValue, newValue, changedFields, changed]);
  const rows = onlyChanged ? keys.filter((k) => changed.has(k)) : keys;
  const switchId = React.useId();
  const hasUnchanged = keys.some((k) => !changed.has(k));

  return (
    <div className={cn("grid gap-3", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">
          {changedFields.length} changed {changedFields.length === 1 ? "field" : "fields"}
        </p>
        <div className="flex items-center gap-3">
          {hasUnchanged && (
            <label htmlFor={switchId} className="flex items-center gap-2 text-xs text-muted-foreground">
              <Switch id={switchId} checked={onlyChanged} onCheckedChange={setOnlyChanged} />
              Changed only
            </label>
          )}
          <CopyButton value={JSON.stringify({ before: oldValue, after: newValue }, null, 2)} label="Copy JSON" />
        </div>
      </div>
      <div className="overflow-hidden rounded-xl border border-border" role="table" aria-label="Changes">
        <div role="row" className="grid grid-cols-[minmax(6rem,10rem)_1fr_1fr] border-b border-border bg-muted/50 text-2xs font-semibold uppercase tracking-wide text-muted-foreground">
          <span role="columnheader" className="px-3 py-2">Field</span>
          <span role="columnheader" className="border-l border-border px-3 py-2">Before</span>
          <span role="columnheader" className="border-l border-border px-3 py-2">After</span>
        </div>
        {rows.length === 0 ? (
          <p className="px-3 py-6 text-center text-sm text-muted-foreground">No field values were recorded.</p>
        ) : (
          rows.map((k) => {
            const inOld = !!oldValue && k in oldValue;
            const inNew = !!newValue && k in newValue;
            const isChanged = changed.has(k);
            return (
              <div key={k} role="row" className="grid grid-cols-[minmax(6rem,10rem)_1fr_1fr] border-b border-border last:border-b-0">
                <span role="cell" className={cn("flex items-start gap-1.5 break-all px-3 py-2 font-mono text-xs", isChanged ? "font-semibold text-foreground" : "text-muted-foreground")}>
                  {isChanged && <span aria-hidden className="mt-1 size-1.5 shrink-0 rounded-full bg-primary" />}
                  {k}
                  {isChanged && <span className="sr-only">(changed)</span>}
                </span>
                <span role="cell" className={cn("flex min-w-0 gap-1.5 border-l border-border px-3 py-2", isChanged && inOld && "bg-destructive/6")}>
                  {isChanged && inOld && <Minus className="mt-0.5 size-3 shrink-0 text-destructive" aria-label="Removed" />}
                  <Value value={oldValue?.[k]} present={inOld} tone={isChanged ? "old" : "same"} />
                </span>
                <span role="cell" className={cn("flex min-w-0 gap-1.5 border-l border-border px-3 py-2", isChanged && inNew && "bg-success/8")}>
                  {isChanged && inNew && <Plus className="mt-0.5 size-3 shrink-0 text-success" aria-label="Added" />}
                  <Value value={newValue?.[k]} present={inNew} tone={isChanged ? "new" : "same"} />
                </span>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
