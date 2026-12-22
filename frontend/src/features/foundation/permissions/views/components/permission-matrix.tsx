import * as React from "react";
import { Badge, Button, Checkbox, SearchInput, Skeleton, SimpleTooltip, cn } from "@wavenexa/ui";
import { Check, Lock, Minus, Save, Undo2 } from "lucide-react";
import { ErrorState, useCan } from "@/shared";
import { useCanGrant } from "@/features/foundation/roles/views/components/permission-checklist";
import { usePermissionMatrix, usePermissionMutations } from "@/features/foundation/permissions/services/api";
import type { MatrixChange, MatrixRole } from "@/features/foundation/permissions/models/types";

const cellKey = (roleId: string, permission: string) => `${roleId}|${permission}`;

/**
 * Roles × permissions grid. System role columns are read-only; custom role cells toggle into a
 * local draft that is saved in one bulk request (PUT /permissions/matrix). Header row and the
 * permission column stay pinned while scrolling.
 */
export function PermissionMatrix() {
  const { data, isLoading, error, refetch } = usePermissionMatrix();
  const { saveMatrix } = usePermissionMutations();
  const canUpdate = useCan("role:update");
  const canGrant = useCanGrant();
  const [search, setSearch] = React.useState("");
  const [draft, setDraft] = React.useState<Map<string, boolean>>(new Map());

  const roleSets = React.useMemo(() => new Map((data?.roles ?? []).map((r) => [r.id, new Set(r.permissions)])), [data]);
  const original = (roleId: string, key: string) => roleSets.get(roleId)?.has(key) ?? false;
  const value = (roleId: string, key: string) => draft.get(cellKey(roleId, key)) ?? original(roleId, key);

  const toggle = (role: MatrixRole, key: string) => {
    const next = !value(role.id, key);
    setDraft((d) => {
      const m = new Map(d);
      if (next === original(role.id, key)) m.delete(cellKey(role.id, key));
      else m.set(cellKey(role.id, key), next);
      return m;
    });
  };

  const q = search.trim().toLowerCase();
  const groups = React.useMemo(
    () =>
      (data?.groups ?? [])
        .map((g) => ({
          ...g,
          permissions: q ? g.permissions.filter((p) => [p.key, p.name, g.module].some((s) => s.toLowerCase().includes(q))) : g.permissions,
        }))
        .filter((g) => g.permissions.length > 0),
    [data, q],
  );

  const save = () => {
    const changes: MatrixChange[] = [...draft].map(([k, granted]) => {
      const [roleId, permission] = k.split("|") as [string, string];
      return { roleId, permission, granted };
    });
    saveMatrix.mutate(changes, { onSuccess: () => setDraft(new Map()) });
  };

  if (isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  const customCount = data.roles.filter((r) => !r.system).length;

  return (
    <div className="grid gap-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter permissions" aria-label="Filter permissions" wrapperClassName="sm:max-w-xs" />
        <p className="text-xs text-muted-foreground sm:ml-auto">
          <Lock className="mr-1 inline size-3" aria-hidden />
          System roles are read-only.{" "}
          {customCount === 0 ? "Create a custom role to edit its column here." : canUpdate ? "Click a custom-role cell to toggle it." : ""}
        </p>
      </div>

      <div className="relative max-h-[70vh] overflow-auto rounded-2xl border border-border bg-surface shadow-sm scrollbar-thin">
        <table className="w-max min-w-full border-separate border-spacing-0 text-sm" aria-label="Role permission matrix">
          <thead>
            <tr>
              <th scope="col" className="sticky left-0 top-0 z-30 min-w-40 border-b border-r border-border bg-surface px-3 py-3 text-left text-xs font-bold uppercase tracking-wide text-muted-foreground sm:min-w-64 sm:px-4">
                Permission
              </th>
              {data.roles.map((r) => (
                <th key={r.id} scope="col" className="sticky top-0 z-20 min-w-28 border-b border-border bg-surface px-3 py-3 text-center align-bottom">
                  <div className="grid justify-items-center gap-1">
                    {r.system ? (
                      <Badge variant="secondary" size="sm">
                        <Lock aria-hidden /> System
                      </Badge>
                    ) : (
                      <span className="size-2.5 rounded-full" style={{ backgroundColor: r.color ?? undefined }} aria-hidden />
                    )}
                    <span className="max-w-32 truncate text-xs font-bold" title={r.description ?? r.name}>
                      {r.name}
                    </span>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {groups.length === 0 && (
              <tr>
                <td colSpan={data.roles.length + 1} className="p-10 text-center text-muted-foreground">
                  No permissions match “{search}”.
                </td>
              </tr>
            )}
            {groups.map((g) => (
              <React.Fragment key={g.module}>
                <tr>
                  <th
                    scope="colgroup"
                    colSpan={data.roles.length + 1}
                    className="sticky left-0 border-b border-border bg-muted/60 px-4 py-1.5 text-left text-2xs font-bold uppercase tracking-wider text-muted-foreground backdrop-blur"
                  >
                    {g.module}
                  </th>
                </tr>
                {g.permissions.map((p) => (
                  <tr key={p.key} className="group">
                    <th scope="row" className="sticky left-0 z-10 border-b border-r border-border bg-surface px-4 py-2 text-left font-normal group-hover:bg-muted/40">
                      <div className="flex items-center gap-1.5 font-medium">
                        {p.name}
                        {!p.system && (
                          <Badge variant="info" size="sm">
                            Custom
                          </Badge>
                        )}
                      </div>
                      <div className="font-mono text-2xs text-muted-foreground">{p.key}</div>
                    </th>
                    {data.roles.map((r) => {
                      const on = value(r.id, p.key);
                      const dirty = draft.has(cellKey(r.id, p.key));
                      if (r.system) {
                        return (
                          <td key={r.id} className="border-b border-border px-3 py-2 text-center group-hover:bg-muted/40">
                            {on ? <Check className="mx-auto size-4 text-success" aria-label="Granted" /> : <Minus className="mx-auto size-4 text-ink-300" aria-label="Not granted" />}
                          </td>
                        );
                      }
                      const locked = !canUpdate || (!on && !canGrant(p));
                      const box = (
                        <Checkbox
                          checked={on}
                          disabled={locked}
                          onCheckedChange={() => toggle(r, p.key)}
                          aria-label={`${p.name} for ${r.name}`}
                        />
                      );
                      return (
                        <td key={r.id} className={cn("border-b border-border px-3 py-2 text-center group-hover:bg-muted/40", dirty && "bg-warning/10")}>
                          <div className="flex justify-center">
                            {locked && canUpdate ? (
                              <SimpleTooltip content="You can't grant a permission you don't have">
                                <span>{box}</span>
                              </SimpleTooltip>
                            ) : (
                              box
                            )}
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {draft.size > 0 && (
        <div
          role="region"
          aria-label="Unsaved matrix changes"
          className="sticky bottom-4 z-40 mx-auto flex w-full max-w-xl items-center gap-3 rounded-2xl border border-border bg-surface/95 px-4 py-3 shadow-lg backdrop-blur animate-in fade-in-0 slide-in-from-bottom-2"
        >
          <span className="size-2 rounded-full bg-warning" aria-hidden />
          <span className="text-sm font-semibold">
            {draft.size} unsaved change{draft.size === 1 ? "" : "s"}
          </span>
          <div className="ml-auto flex gap-2">
            <Button variant="ghost" size="sm" leftIcon={<Undo2 />} onClick={() => setDraft(new Map())} disabled={saveMatrix.isPending}>
              Discard
            </Button>
            <Button size="sm" leftIcon={<Save />} loading={saveMatrix.isPending} onClick={save}>
              Save changes
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
