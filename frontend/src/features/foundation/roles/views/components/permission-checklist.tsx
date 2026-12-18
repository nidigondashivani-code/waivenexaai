import * as React from "react";
import { Badge, Checkbox, SearchInput, Skeleton, SimpleTooltip, cn } from "@wavenexa/ui";
import { Lock } from "lucide-react";
import { ErrorState, useOrg } from "@/shared";
import { usePermissionCatalog } from "@/features/foundation/permissions/services/api";
import type { CatalogEntry } from "@/features/foundation/permissions/models/types";

const ADMIN_RANK = 40;
const RANK: Record<string, number> = { OWNER: 50, ADMIN: ADMIN_RANK, MANAGER: 30, MEMBER: 20, VIEWER: 10 };

/**
 * Mirrors the API's escalation guard so the UI never offers a grant the server will refuse:
 * you can grant what you hold; the owner can grant anything; admins can also grant custom permissions.
 */
export function useCanGrant() {
  const { role, permissions } = useOrg();
  return React.useCallback(
    (p: Pick<CatalogEntry, "key" | "system">) => role === "OWNER" || permissions.has(p.key) || (!p.system && (RANK[role] ?? 0) >= ADMIN_RANK),
    [role, permissions],
  );
}

/**
 * Permission picker grouped by module: search, per-group select-all, and permissions the current
 * user can't grant shown locked (already-granted ones stay checked and can still be removed).
 */
export function PermissionChecklist({
  value,
  onChange,
  id,
  disabled,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  id?: string;
  disabled?: boolean;
}) {
  const { data, isLoading, error, refetch } = usePermissionCatalog();
  const canGrant = useCanGrant();
  const [search, setSearch] = React.useState("");
  const selected = React.useMemo(() => new Set(value), [value]);
  const q = search.trim().toLowerCase();

  const groups = React.useMemo(
    () =>
      (data?.groups ?? [])
        .map((g) => ({
          ...g,
          permissions: q
            ? g.permissions.filter((p) => [p.key, p.name, p.module, p.description ?? ""].some((s) => s.toLowerCase().includes(q)))
            : g.permissions,
        }))
        .filter((g) => g.permissions.length > 0),
    [data, q],
  );

  const toggle = (key: string, on: boolean) => {
    const next = new Set(selected);
    if (on) next.add(key);
    else next.delete(key);
    onChange([...next]);
  };

  const toggleGroup = (entries: CatalogEntry[], on: boolean) => {
    const next = new Set(selected);
    for (const p of entries) {
      if (on && canGrant(p)) next.add(p.key);
      if (!on) next.delete(p.key);
    }
    onChange([...next]);
  };

  if (isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        <Skeleton className="h-9" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;

  return (
    <div id={id} className="grid gap-3">
      <div className="flex items-center gap-2">
        <SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter permissions" aria-label="Filter permissions" wrapperClassName="flex-1" />
        <Badge variant="soft" size="sm" aria-live="polite">
          {value.length} selected
        </Badge>
      </div>
      <div className="grid max-h-[26rem] gap-2 overflow-y-auto rounded-xl border border-border p-2 scrollbar-thin">
        {groups.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">No permissions match “{search}”.</p>}
        {groups.map((g) => {
          const grantable = g.permissions.filter((p) => canGrant(p));
          const checkedCount = g.permissions.filter((p) => selected.has(p.key)).length;
          const all = checkedCount === g.permissions.length;
          const gid = `${id ?? "perm"}-${g.module.replace(/\W+/g, "-")}`;
          return (
            <fieldset key={g.module} className="rounded-lg bg-muted/30 p-2.5" disabled={disabled}>
              <legend className="sr-only">{g.module}</legend>
              <div className="mb-1.5 flex items-center gap-2">
                <Checkbox
                  id={gid}
                  checked={all ? true : checkedCount ? "indeterminate" : false}
                  disabled={disabled || (grantable.length === 0 && checkedCount === 0)}
                  onCheckedChange={() => toggleGroup(g.permissions, !all)}
                  aria-label={`Select all ${g.module} permissions`}
                />
                <label htmlFor={gid} className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
                  {g.module}
                </label>
                <span className="ml-auto text-2xs tabular-nums text-muted-foreground">
                  {checkedCount}/{g.permissions.length}
                </span>
              </div>
              <ul className="grid gap-0.5 sm:grid-cols-2">
                {g.permissions.map((p) => {
                  const cid = `${gid}-${p.key}`;
                  const locked = !canGrant(p) && !selected.has(p.key);
                  return (
                    <li key={p.key}>
                      <label
                        htmlFor={cid}
                        className={cn(
                          "flex cursor-pointer items-start gap-2 rounded-md px-1.5 py-1.5 transition-colors hover:bg-surface",
                          locked && "cursor-not-allowed opacity-60",
                        )}
                      >
                        <Checkbox id={cid} className="mt-0.5" checked={selected.has(p.key)} disabled={disabled || locked} onCheckedChange={(c) => toggle(p.key, c === true)} />
                        <span className="min-w-0">
                          <span className="flex items-center gap-1 text-sm font-medium">
                            {p.name}
                            {!p.system && (
                              <Badge variant="info" size="sm">
                                Custom
                              </Badge>
                            )}
                            {locked && (
                              <SimpleTooltip content="You can't grant a permission you don't have">
                                <Lock className="size-3 text-muted-foreground" aria-label="Locked" />
                              </SimpleTooltip>
                            )}
                          </span>
                          <span className="block truncate font-mono text-2xs text-muted-foreground">{p.key}</span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </fieldset>
          );
        })}
      </div>
    </div>
  );
}
