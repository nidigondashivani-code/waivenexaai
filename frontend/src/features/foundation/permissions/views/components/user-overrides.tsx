import * as React from "react";
import {
  Alert,
  Badge,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  cn,
} from "@wavenexa/ui";
import { Ban, Check, CircleCheck, CircleSlash, MoreHorizontal, ShieldPlus, Undo2, UserSearch, X } from "lucide-react";
import { EmptyCard, ErrorState, MemberPicker, SectionCard, UserCell, useCan } from "@/shared";
import { useCanGrant } from "@/features/foundation/roles/views/components/permission-checklist";
import { useEffectivePermissions, usePermissionMutations } from "@/features/foundation/permissions/services/api";
import type { EffectivePermission, OverrideEffect, PermissionSource } from "@/features/foundation/permissions/models/types";

const SOURCE_BADGE: Record<PermissionSource, { label: string; variant: "soft" | "secondary" | "success" | "destructive" | "info" }> = {
  BASE_ROLE: { label: "Base role", variant: "secondary" },
  CUSTOM_ROLE: { label: "Custom role", variant: "info" },
  ALLOW: { label: "Allowed", variant: "success" },
  DENY: { label: "Denied", variant: "destructive" },
};

type Filter = "all" | "granted" | "missing" | "overridden";

/** Pick a member, see their effective permissions (with where each comes from) and manage ALLOW / DENY overrides. */
export function UserOverridesPanel({ userId, onUserChange }: { userId: string | null; onUserChange: (id: string | null) => void }) {
  const { data, isLoading, error, refetch } = useEffectivePermissions(userId);
  const { setOverride, removeOverride } = usePermissionMutations();
  const canManage = useCan("member:update-role");
  const canGrant = useCanGrant();
  const [search, setSearch] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("all");

  const q = search.trim().toLowerCase();
  const rows = (data?.permissions ?? []).filter((p) => {
    if (filter === "granted" && !p.granted) return false;
    if (filter === "missing" && p.granted) return false;
    if (filter === "overridden" && !p.sources.some((s) => s === "ALLOW" || s === "DENY")) return false;
    return !q || [p.key, p.name, p.module].some((s) => s.toLowerCase().includes(q));
  });
  const grouped = React.useMemo(() => {
    const m = new Map<string, EffectivePermission[]>();
    for (const p of rows) m.set(p.module, [...(m.get(p.module) ?? []), p]);
    return [...m];
  }, [rows]);

  const editable = canManage && !!data?.restrictable;
  const apply = (p: EffectivePermission, effect: OverrideEffect) => setOverride.mutate({ userId: userId!, permission: p.key, effect });
  const clear = (key: string) => removeOverride.mutate({ userId: userId!, permission: key });
  const busy = setOverride.isPending || removeOverride.isPending;

  return (
    <div className="grid gap-4">
      <SectionCard title="Member" description="Choose whose access to inspect. Overrides apply on top of their base role and custom roles.">
        <div className="max-w-md">
          <MemberPicker value={userId} onChange={onUserChange} placeholder="Search for a member" aria-label="Member" />
        </div>
      </SectionCard>

      {!userId ? (
        <EmptyCard icon={<UserSearch />} title="Pick a member" description="See every permission they have, why they have it, and grant or deny individual permissions." />
      ) : isLoading ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-28" />
          <Skeleton className="h-72" />
        </div>
      ) : error || !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          <SectionCard
            title={<UserCell user={data.user} subtitle={data.user.email} />}
            action={
              <Badge variant="soft" size="lg" className="tabular-nums">
                {data.grantedCount} of {data.permissions.length} granted
              </Badge>
            }
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Base role</span>
                <div>
                  <Badge variant="secondary">{data.roleName}</Badge>
                </div>
              </div>
              <div className="grid gap-1.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Custom roles</span>
                <div className="flex flex-wrap gap-1.5">
                  {data.customRoles.length === 0 ? (
                    <span className="text-sm text-muted-foreground">None</span>
                  ) : (
                    data.customRoles.map((r) => (
                      <Badge key={r.id} variant="outline">
                        <span className="size-2 rounded-full" style={{ backgroundColor: r.color }} aria-hidden />
                        {r.name}
                      </Badge>
                    ))
                  )}
                </div>
              </div>
            </div>
            {!data.restrictable && (
              <Alert variant="info" title="The owner always has every permission" className="mt-4">
                Owner access can't be restricted, so overrides are not available.
              </Alert>
            )}
            {data.overrides.length > 0 && (
              <div className="mt-4 grid gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Overrides</span>
                <ul className="flex flex-wrap gap-2">
                  {data.overrides.map((o) => (
                    <li key={o.id}>
                      <Badge variant={o.effect === "ALLOW" ? "success" : "destructive"} size="lg" className="gap-1.5 pr-1">
                        {o.effect === "ALLOW" ? <Check aria-hidden /> : <Ban aria-hidden />}
                        <span className="font-mono text-xs">{o.permission}</span>
                        {canManage && (
                          <button
                            type="button"
                            onClick={() => clear(o.permission)}
                            disabled={busy}
                            aria-label={`Remove ${o.effect.toLowerCase()} override for ${o.permission}`}
                            className="grid size-5 place-items-center rounded-full hover:bg-black/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            <X className="size-3" />
                          </button>
                        )}
                      </Badge>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </SectionCard>

          <SectionCard title="Effective permissions" description="What this member can do right now, and where each permission comes from.">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Filter permissions" aria-label="Filter permissions" wrapperClassName="sm:max-w-xs" />
              <Select value={filter} onValueChange={(v) => setFilter(v as Filter)}>
                <SelectTrigger size="sm" className="sm:w-44" aria-label="Show">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All permissions</SelectItem>
                  <SelectItem value="granted">Granted</SelectItem>
                  <SelectItem value="missing">Not granted</SelectItem>
                  <SelectItem value="overridden">With overrides</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {grouped.length === 0 ? (
              <p className="p-8 text-center text-sm text-muted-foreground">No permissions match.</p>
            ) : (
              <div className="grid gap-4">
                {grouped.map(([module, perms]) => (
                  <div key={module} className="grid gap-1">
                    <h4 className="text-2xs font-bold uppercase tracking-wider text-muted-foreground">{module}</h4>
                    <ul className="grid divide-y divide-border rounded-xl border border-border">
                      {perms.map((p) => {
                        const override = p.sources.includes("ALLOW") ? "ALLOW" : p.sources.includes("DENY") ? "DENY" : null;
                        return (
                          <li key={p.key} className={cn("flex items-center gap-3 px-3 py-2", !p.granted && "bg-muted/30")}>
                            {p.granted ? (
                              <CircleCheck className="size-4 shrink-0 text-success" aria-label="Granted" />
                            ) : (
                              <CircleSlash className="size-4 shrink-0 text-ink-300" aria-label="Not granted" />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className={cn("text-sm font-medium", !p.granted && "text-muted-foreground")}>{p.name}</span>
                                {!p.system && (
                                  <Badge variant="info" size="sm">
                                    Custom
                                  </Badge>
                                )}
                              </div>
                              <span className="font-mono text-2xs text-muted-foreground">{p.key}</span>
                            </div>
                            <div className="hidden flex-wrap justify-end gap-1 sm:flex">
                              {p.sources.map((s) => (
                                <Badge key={s} variant={SOURCE_BADGE[s].variant} size="sm" title={s === "CUSTOM_ROLE" ? p.roles.join(", ") : undefined}>
                                  {s === "CUSTOM_ROLE" && p.roles.length ? p.roles.join(", ") : SOURCE_BADGE[s].label}
                                </Badge>
                              ))}
                            </div>
                            {editable && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button variant="ghost" size="icon-sm" aria-label={`Override ${p.key}`} disabled={busy}>
                                    <MoreHorizontal />
                                  </Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-48">
                                  {override !== "ALLOW" && (
                                    <DropdownMenuItem disabled={!canGrant(p)} onSelect={() => apply(p, "ALLOW")}>
                                      <ShieldPlus /> Allow
                                    </DropdownMenuItem>
                                  )}
                                  {override !== "DENY" && (
                                    <DropdownMenuItem disabled={!canGrant(p)} onSelect={() => apply(p, "DENY")}>
                                      <Ban /> Deny
                                    </DropdownMenuItem>
                                  )}
                                  {override && (
                                    <>
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem onSelect={() => clear(p.key)}>
                                        <Undo2 /> Remove override
                                      </DropdownMenuItem>
                                    </>
                                  )}
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  );
}
