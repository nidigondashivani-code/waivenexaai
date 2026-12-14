"use client";

import * as React from "react";
import { Avatar, Badge, Button, Popover, PopoverContent, PopoverTrigger, SearchInput, Spinner, cn } from "@wavenexa/ui-components";
import { Check, ChevronsUpDown, X } from "lucide-react";

export interface PickerOption {
  value: string;
  label: string;
  description?: string;
  avatar?: { name: string; src?: string | null };
}

interface BaseProps {
  options: PickerOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  /** Server-side search: called with the typed text (debounce upstream). */
  onSearch?: (text: string) => void;
  loading?: boolean;
  disabled?: boolean;
  id?: string;
  emptyText?: string;
  className?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

/** Looks like a checkbox. The option around it is the control, and a real checkbox is a button, which can't go inside another. */
function CheckMark({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-[5px] border border-ink-300 bg-surface shadow-xs transition-colors dark:border-ink-600",
        checked && "border-primary bg-primary text-primary-foreground dark:border-primary",
      )}
    >
      {checked && <Check className="size-3" strokeWidth={3} />}
    </span>
  );
}

function OptionRow({ o, selected, multi }: { o: PickerOption; selected: boolean; multi: boolean }) {
  return (
    <>
      {multi && <CheckMark checked={selected} />}
      {o.avatar && <Avatar name={o.avatar.name} src={o.avatar.src ?? undefined} size="xs" />}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium">{o.label}</span>
        {o.description && <span className="block truncate text-xs text-muted-foreground">{o.description}</span>}
      </span>
      {!multi && selected && <Check className="size-4 text-primary" aria-hidden />}
    </>
  );
}

function useFilter(options: PickerOption[], onSearch?: (t: string) => void) {
  const [text, setText] = React.useState("");
  const visible = React.useMemo(() => {
    if (onSearch) return options;
    const q = text.trim().toLowerCase();
    return q ? options.filter((o) => `${o.label} ${o.description ?? ""}`.toLowerCase().includes(q)) : options;
  }, [options, text, onSearch]);
  const change = (t: string) => {
    setText(t);
    onSearch?.(t);
  };
  return { text, change, visible };
}

function List({
  visible,
  isSelected,
  onPick,
  multi,
  loading,
  emptyText,
}: {
  visible: PickerOption[];
  isSelected: (v: string) => boolean;
  onPick: (v: string) => void;
  multi: boolean;
  loading?: boolean;
  emptyText: string;
}) {
  return (
    <div role="listbox" aria-multiselectable={multi || undefined} className="max-h-64 overflow-y-auto p-1 scrollbar-thin">
      {loading ? (
        <div className="grid place-items-center py-6">
          <Spinner size="sm" />
        </div>
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{emptyText}</p>
      ) : (
        visible.map((o) => (
          <button
            key={o.value}
            type="button"
            role="option"
            aria-selected={isSelected(o.value)}
            onClick={() => onPick(o.value)}
            className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left outline-none transition-colors hover:bg-muted focus-visible:bg-muted"
          >
            <OptionRow o={o} selected={isSelected(o.value)} multi={multi} />
          </button>
        ))
      )}
    </div>
  );
}

/** Searchable single select (combobox). `value` null = nothing selected. */
export function ComboBox({
  value,
  onChange,
  allowClear = true,
  ...props
}: BaseProps & { value: string | null | undefined; onChange: (v: string | null) => void; allowClear?: boolean }) {
  const [open, setOpen] = React.useState(false);
  const { text, change, visible } = useFilter(props.options, props.onSearch);
  const current = props.options.find((o) => o.value === value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          id={props.id}
          type="button"
          variant="outline"
          disabled={props.disabled}
          aria-invalid={props["aria-invalid"]}
          aria-describedby={props["aria-describedby"]}
          className={cn("h-10 w-full justify-between px-3 font-normal", props.className)}
        >
          <span className={cn("flex min-w-0 items-center gap-2 truncate", !current && "text-ink-400")}>
            {current?.avatar && <Avatar name={current.avatar.name} src={current.avatar.src ?? undefined} size="xs" />}
            {current?.label ?? props.placeholder ?? "Select…"}
          </span>
          <span className="flex items-center gap-1">
            {allowClear && current && (
              <span
                role="button"
                tabIndex={0}
                aria-label="Clear selection"
                onClick={(e) => {
                  e.stopPropagation();
                  onChange(null);
                }}
                onKeyDown={(e) => e.key === "Enter" && onChange(null)}
                className="rounded p-0.5 text-muted-foreground hover:bg-muted"
              >
                <X className="size-3.5" />
              </span>
            )}
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0">
        <div className="border-b border-border p-2">
          <SearchInput size="sm" value={text} onChange={(e) => change(e.target.value)} placeholder={props.searchPlaceholder ?? "Search…"} autoFocus />
        </div>
        <List
          visible={visible}
          isSelected={(v) => v === value}
          onPick={(v) => {
            onChange(v);
            setOpen(false);
          }}
          multi={false}
          loading={props.loading}
          emptyText={props.emptyText ?? "No matches"}
        />
      </PopoverContent>
    </Popover>
  );
}

/** Searchable multi select with removable chips. */
export function MultiSelect({ value, onChange, max, ...props }: BaseProps & { value: string[]; onChange: (v: string[]) => void; max?: number }) {
  const [open, setOpen] = React.useState(false);
  const { text, change, visible } = useFilter(props.options, props.onSearch);
  // Remember labels of selected values even when a server search no longer returns them.
  const known = React.useRef(new Map<string, PickerOption>());
  for (const o of props.options) known.current.set(o.value, o);
  const selected = new Set(value);
  const toggle = (v: string) => {
    if (selected.has(v)) onChange(value.filter((x) => x !== v));
    else if (!max || value.length < max) onChange([...value, v]);
  };
  return (
    <div className={cn("grid gap-2", props.className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={props.id}
            type="button"
            variant="outline"
            disabled={props.disabled}
            aria-invalid={props["aria-invalid"]}
            aria-describedby={props["aria-describedby"]}
            className="h-10 w-full justify-between px-3 font-normal"
          >
            <span className={cn("truncate", value.length === 0 && "text-ink-400")}>
              {value.length === 0 ? (props.placeholder ?? "Select…") : `${value.length} selected`}
            </span>
            <ChevronsUpDown className="size-4 text-muted-foreground" />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] min-w-64 p-0">
          <div className="border-b border-border p-2">
            <SearchInput size="sm" value={text} onChange={(e) => change(e.target.value)} placeholder={props.searchPlaceholder ?? "Search…"} autoFocus />
          </div>
          <List visible={visible} isSelected={(v) => selected.has(v)} onPick={toggle} multi loading={props.loading} emptyText={props.emptyText ?? "No matches"} />
        </PopoverContent>
      </Popover>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label="Selected">
          {value.map((v) => {
            const o = known.current.get(v);
            return (
              <li key={v}>
                <Badge variant="secondary" className="gap-1.5 py-1 pl-1.5 pr-1">
                  {o?.avatar && <Avatar name={o.avatar.name} src={o.avatar.src ?? undefined} size="xs" className="size-4" />}
                  <span className="max-w-40 truncate">{o?.label ?? v}</span>
                  <button type="button" onClick={() => toggle(v)} aria-label={`Remove ${o?.label ?? v}`} className="rounded-full p-0.5 hover:bg-background">
                    <X className="size-3" />
                  </button>
                </Badge>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Free-text chips (domains, CIDRs, tags). Enter or comma adds; validates each entry. */
export function TagInput({
  value,
  onChange,
  placeholder,
  validate,
  id,
  max = 100,
  ...aria
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder?: string;
  /** Return an error message to reject an entry. */
  validate?: (entry: string) => string | null;
  id?: string;
  max?: number;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}) {
  const [draft, setDraft] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const add = () => {
    const entries = draft.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean);
    const next = [...value];
    for (const e of entries) {
      const err = validate?.(e);
      if (err) {
        setError(err);
        return;
      }
      if (!next.includes(e) && next.length < max) next.push(e);
    }
    onChange(next);
    setDraft("");
    setError(null);
  };
  return (
    <div className="grid gap-2">
      <div className="flex min-h-10 flex-wrap items-center gap-1.5 rounded-lg border border-input bg-surface px-2 py-1.5 shadow-xs focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/20">
        {value.map((v) => (
          <Badge key={v} variant="secondary" className="gap-1 py-0.5 pl-2 pr-1 font-mono">
            {v}
            <button type="button" onClick={() => onChange(value.filter((x) => x !== v))} aria-label={`Remove ${v}`} className="rounded-full p-0.5 hover:bg-background">
              <X className="size-3" />
            </button>
          </Badge>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === ",") {
              e.preventDefault();
              add();
            } else if (e.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1));
          }}
          onBlur={() => draft && add()}
          placeholder={value.length ? "" : placeholder}
          aria-invalid={aria["aria-invalid"] || !!error || undefined}
          aria-describedby={aria["aria-describedby"]}
          className="min-w-32 flex-1 bg-transparent px-1 text-sm outline-none placeholder:text-ink-400"
        />
      </div>
      {error && <p className="text-xs font-medium text-destructive" role="alert">{error}</p>}
    </div>
  );
}
