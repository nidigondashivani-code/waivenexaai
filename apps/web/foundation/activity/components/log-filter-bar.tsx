"use client";

import * as React from "react";
import { Button, Input, SearchInput, Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@wavenexa/ui-components";
import { RotateCcw } from "lucide-react";
import { ComboBox, useMemberOptions } from "../../shared";

export interface FilterSelect {
  id: string;
  label: string;
  value: string | undefined;
  options: { value: string; label: string; group?: string }[];
  className?: string;
}

export interface LogFilterBarProps {
  search: string;
  onSearch: (value: string) => void;
  searchPlaceholder: string;
  selects: FilterSelect[];
  onSelect: (id: string, value: string | undefined) => void;
  actorUserId?: string;
  onActor: (userId: string | undefined) => void;
  from?: string;
  to?: string;
  onRange: (range: { from?: string; to?: string }) => void;
  /** Extra filters rendered after the built-ins (e.g. an entity id field). */
  children?: React.ReactNode;
  active: boolean;
  onReset: () => void;
  fetching?: boolean;
}

const ALL = "__all";

/** Filter row for log screens: search, enum selects, actor, date range and reset. */
export function LogFilterBar(props: LogFilterBarProps) {
  const today = new Date().toISOString().slice(0, 10);
  return (
    <div className="grid gap-2 rounded-2xl border border-border bg-card p-3 shadow-sm" role="search" aria-label="Filters">
      <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-center">
        <SearchInput
          value={props.search}
          onChange={(e) => props.onSearch(e.target.value)}
          placeholder={props.searchPlaceholder}
          aria-label={props.searchPlaceholder}
          wrapperClassName="lg:max-w-xs lg:flex-1"
          size="sm"
        />
        {props.selects.map((s) => {
          const groups = [...new Set(s.options.map((o) => o.group).filter(Boolean))] as string[];
          return (
            <Select key={s.id} value={s.value ?? ALL} onValueChange={(v) => props.onSelect(s.id, v === ALL ? undefined : v)}>
              <SelectTrigger size="sm" className={s.className ?? "lg:w-44"} aria-label={s.label}>
                <SelectValue placeholder={s.label} />
              </SelectTrigger>
              <SelectContent className="max-h-80">
                <SelectItem value={ALL}>All {s.label.toLowerCase()}</SelectItem>
                {groups.length
                  ? groups.map((g) => (
                      <SelectGroup key={g}>
                        <SelectLabel>{g}</SelectLabel>
                        {s.options
                          .filter((o) => o.group === g)
                          .map((o) => (
                            <SelectItem key={o.value} value={o.value}>
                              {o.label}
                            </SelectItem>
                          ))}
                      </SelectGroup>
                    ))
                  : s.options.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {o.label}
                      </SelectItem>
                    ))}
              </SelectContent>
            </Select>
          );
        })}
        <ActorFilter value={props.actorUserId} onChange={props.onActor} />
        {props.children}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          From
          <Input type="date" size="sm" className="w-36" max={props.to || today} value={props.from ?? ""} onChange={(e) => props.onRange({ from: e.target.value || undefined, to: props.to })} aria-label="From date" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          To
          <Input type="date" size="sm" className="w-36" min={props.from} max={today} value={props.to ?? ""} onChange={(e) => props.onRange({ from: props.from, to: e.target.value || undefined })} aria-label="To date" />
        </label>
        <div className="flex gap-1" role="group" aria-label="Quick ranges">
          {[
            { label: "24h", days: 1 },
            { label: "7d", days: 7 },
            { label: "30d", days: 30 },
          ].map((r) => (
            <Button
              key={r.label}
              type="button"
              variant="ghost"
              size="xs"
              onClick={() => props.onRange({ from: new Date(Date.now() - r.days * 86_400_000).toISOString().slice(0, 10), to: undefined })}
            >
              {r.label}
            </Button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {props.fetching && (
            <span className="text-xs text-muted-foreground" aria-live="polite">
              Updatingâ€¦
            </span>
          )}
          {props.active && (
            <Button type="button" variant="ghost" size="sm" leftIcon={<RotateCcw />} onClick={props.onReset}>
              Reset filters
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

function ActorFilter({ value, onChange }: { value: string | undefined; onChange: (v: string | undefined) => void }) {
  const id = React.useId();
  const { options, setSearch, loading } = useMemberOptions(value ? [value] : []);
  return (
    <div className="lg:w-52">
      <label htmlFor={id} className="sr-only">
        Filter by user
      </label>
      <ComboBox
        id={id}
        value={value ?? null}
        onChange={(v) => onChange(v ?? undefined)}
        options={options}
        onSearch={setSearch}
        loading={loading}
        placeholder="Any user"
        searchPlaceholder="Search people…"
        emptyText="No members found"
        className="h-8 text-xs"
      />
    </div>
  );
}
