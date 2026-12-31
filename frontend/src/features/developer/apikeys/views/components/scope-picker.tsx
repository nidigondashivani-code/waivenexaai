import * as React from "react";
import { Badge, Button, Checkbox, SearchInput, Skeleton, cn } from "@wavenexa/ui";
import { ChevronDown } from "lucide-react";
import type { ScopeGroup } from "@/features/developer/apikeys/models/types";

export interface ScopePickerProps {
  groups: ScopeGroup[] | undefined;
  value: string[];
  onChange: (next: string[]) => void;
  loading?: boolean;
  id?: string;
  invalid?: boolean;
  className?: string;
  compact?: boolean;
  /** Labels, so the same grouped picker serves webhook events. */
  searchPlaceholder?: string;
  emptyText?: string;
  label?: string;
}

/**
 * Permission scopes grouped by module with per-module "select all", search and a running count.
 * Only scopes the current user holds are offered (the API enforces the same rule).
 */
export function ScopePicker({
  groups,
  value,
  onChange,
  loading,
  id,
  invalid,
  className,
  compact,
  searchPlaceholder = "Search permissions",
  emptyText = "You don't hold any permissions you could grant.",
  label = "Scopes",
}: ScopePickerProps) {
  const [query, setQuery] = React.useState("");
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());
  const selected = React.useMemo(() => new Set(value), [value]);
  const q = query.trim().toLowerCase();

  const visible = React.useMemo(
    () =>
      (groups ?? [])
        .map((g) => ({
          ...g,
          scopes: q ? g.scopes.filter((s) => `${s.key} ${s.name} ${s.module}`.toLowerCase().includes(q)) : g.scopes,
        }))
        .filter((g) => g.scopes.length > 0),
    [groups, q],
  );

  const setMany = (keys: string[], on: boolean) => {
    const next = new Set(selected);
    for (const k of keys) {
      if (on) next.add(k);
      else next.delete(k);
    }
    onChange([...next]);
  };
  const toggleGroup = (module: string) =>
    setCollapsed((c) => {
      const next = new Set(c);
      if (next.has(module)) next.delete(module);
      else next.add(module);
      return next;
    });

  const allKeys = (groups ?? []).flatMap((g) => g.scopes.map((s) => s.key));

  if (loading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        <Skeleton className="h-9" />
        <Skeleton className="h-32" />
      </div>
    );
  }

  return (
    <div id={id} className={cn("grid gap-2 rounded-xl border border-border p-3", invalid && "border-destructive", className)}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput size="sm" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={searchPlaceholder} aria-label={searchPlaceholder} wrapperClassName="sm:max-w-60" />
        <div className="flex items-center gap-2 sm:ml-auto">
          <Badge variant={value.length ? "soft" : "secondary"} size="sm" aria-live="polite">
            {value.length} selected
          </Badge>
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange(allKeys)} disabled={!allKeys.length}>
            Select all
          </Button>
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange([])} disabled={!value.length}>
            Clear
          </Button>
        </div>
      </div>

      {visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{q ? "Nothing matches your search." : emptyText}</p>
      ) : (
        <div
          // Keep Radix's absolutely positioned checkbox inputs inside this scroll area.
          className={cn("relative grid max-h-80 gap-1 overflow-y-auto pr-1 scrollbar-thin", compact && "h-[clamp(8rem,calc(100dvh-43rem),12rem)] content-start overscroll-contain")}
          role="group"
          aria-label={label}
        >
          {visible.map((g) => {
            const keys = g.scopes.map((s) => s.key);
            const count = keys.filter((k) => selected.has(k)).length;
            const state = count === 0 ? false : count === keys.length ? true : "indeterminate";
            const open = q !== "" || !collapsed.has(g.module);
            const groupId = `${id ?? "scopes"}-${g.module.replace(/\W+/g, "-")}`;
            return (
              <section key={g.module} className="rounded-lg border border-border/70 bg-muted/20">
                <div className="flex items-center gap-2.5 px-2.5 py-2">
                  <Checkbox checked={state} onCheckedChange={() => setMany(keys, state !== true)} aria-label={`All of ${g.module}`} />
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => toggleGroup(g.module)} aria-expanded={open} aria-controls={groupId}>
                    <span className="truncate text-sm font-semibold">{g.module}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {count}/{keys.length}
                    </span>
                    <ChevronDown className={cn("ml-auto size-4 text-muted-foreground transition-transform", !open && "-rotate-90")} aria-hidden />
                  </button>
                </div>
                {open && (
                  <ul id={groupId} className="grid gap-0.5 border-t border-border/70 px-2.5 py-1.5 sm:grid-cols-2">
                    {g.scopes.map((s) => {
                      const cid = `${groupId}-${s.key.replace(/\W+/g, "-")}`;
                      return (
                        <li key={s.key} className="flex items-start gap-2.5 rounded-md px-1 py-1.5 hover:bg-muted/60">
                          <Checkbox id={cid} checked={selected.has(s.key)} onCheckedChange={(c) => setMany([s.key], c === true)} className="mt-0.5" />
                          <label htmlFor={cid} className="min-w-0 cursor-pointer" title={s.description ?? undefined}>
                            <span className="block truncate text-sm font-medium">
                              {s.name}
                              {s.custom && (
                                <Badge variant="outline" size="sm" className="ml-1.5 align-middle">
                                  Custom
                                </Badge>
                              )}
                            </span>
                            <span className="block truncate font-mono text-2xs text-muted-foreground">{s.key}</span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Compact read-only list of scopes as badges. */
export function ScopeBadges({ scopes, max = 6 }: { scopes: string[]; max?: number }) {
  if (scopes.length === 0) return <span className="text-sm text-muted-foreground">No scopes</span>;
  const shown = scopes.slice(0, max);
  return (
    <ul className="flex flex-wrap gap-1" aria-label="Scopes">
      {shown.map((s) => (
        <li key={s}>
          <Badge variant="secondary" size="sm" className="font-mono">
            {s}
          </Badge>
        </li>
      ))}
      {scopes.length > max && (
        <li>
          <Badge variant="outline" size="sm">
            +{scopes.length - max} more
          </Badge>
        </li>
      )}
    </ul>
  );
}
