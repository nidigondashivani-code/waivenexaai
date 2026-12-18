import * as React from "react";
import { Badge, Button, SearchInput, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { ChevronLeft, ChevronRight, UserMinus, UserPlus, Users } from "lucide-react";
import { ErrorState, MemberMultiPicker, ROLE_LABELS, StatusBadge, TimeAgo, UserCell, useCan, useConfirm, useDebouncedValue } from "@/shared";
import { useRoleMembers, useRoleMutations } from "@/features/foundation/roles/services/api";
import type { RoleRef } from "@/features/foundation/roles/models/types";

const PAGE_SIZE = 20;

/** Members of a role. Custom roles can be assigned / taken away here (member:update-role). */
export function RoleMembersSheet({ target, onClose }: { target: RoleRef | null; onClose: () => void }) {
  const [search, setSearch] = React.useState("");
  const [page, setPage] = React.useState(1);
  const debounced = useDebouncedValue(search, 300);
  const { data, isLoading, isFetching, error, refetch } = useRoleMembers(target, { page, pageSize: PAGE_SIZE, search: debounced || undefined });
  const { assign, unassign } = useRoleMutations();
  const confirm = useConfirm();
  const canAssign = useCan("member:update-role") && target?.kind === "custom";
  const [adding, setAdding] = React.useState<string[]>([]);

  const key = target ? `${target.kind}:${target.role.id}` : "";
  React.useEffect(() => {
    setSearch("");
    setPage(1);
    setAdding([]);
  }, [key]);
  React.useEffect(() => setPage(1), [debounced]);

  const name = target?.role.name ?? "Role";

  return (
    <Sheet open={!!target} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex items-center gap-2">
            {target?.kind === "custom" && <span className="size-2.5 rounded-full" style={{ backgroundColor: target.role.color }} aria-hidden />}
            {name}
            <Badge variant={target?.kind === "system" ? "secondary" : "soft"} size="sm">
              {target?.kind === "system" ? "System role" : "Custom role"}
            </Badge>
          </SheetTitle>
          <SheetDescription>
            {target?.kind === "system" ? "People whose base role is " + name + "." : "People who have this role on top of their base role."}
          </SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-4 overflow-y-auto p-5 scrollbar-thin">
          {canAssign && target?.kind === "custom" && (
            <div className="grid gap-2 rounded-xl border border-dashed border-border p-3">
              <MemberMultiPicker value={adding} onChange={setAdding} placeholder="Assign this role to…" aria-label="People to assign the role to" />
              {adding.length > 0 && (
                <div className="flex justify-end gap-2">
                  <Button variant="ghost" size="sm" onClick={() => setAdding([])}>
                    Clear
                  </Button>
                  <Button
                    size="sm"
                    leftIcon={<UserPlus />}
                    loading={assign.isPending}
                    onClick={() => assign.mutate({ id: target.role.id, userIds: adding }, { onSuccess: () => setAdding([]) })}
                  >
                    Assign to {adding.length === 1 ? "1 person" : `${adding.length} people`}
                  </Button>
                </div>
              )}
            </div>
          )}

          <SearchInput size="sm" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search members" aria-label="Search members" />

          {isLoading ? (
            <div className="grid gap-2" aria-busy="true">
              {Array.from({ length: 4 }, (_, i) => (
                <Skeleton key={i} className="h-12" />
              ))}
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : !data || data.items.length === 0 ? (
            <div className="grid justify-items-center gap-2 rounded-xl bg-muted/40 p-8 text-center">
              <Users className="size-6 text-muted-foreground" aria-hidden />
              <p className="text-sm font-semibold">{debounced ? "No members match your search" : "Nobody has this role yet"}</p>
            </div>
          ) : (
            <>
              <ul className={"grid divide-y divide-border rounded-xl border border-border" + (isFetching ? " opacity-70" : "")}>
                {data.items.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                    <UserCell user={m} subtitle={m.jobTitle ?? m.email} className="flex-1" />
                    {target?.kind === "custom" && m.role && <span className="hidden text-xs text-muted-foreground sm:inline">{ROLE_LABELS[m.role]}</span>}
                    {m.status && m.status !== "ACTIVE" && <StatusBadge status={m.status} />}
                    <TimeAgo value={m.assignedAt} className="hidden text-xs text-muted-foreground md:inline" />
                    {canAssign && target?.kind === "custom" && (
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Remove ${target.role.name} from ${m.name}`}
                        onClick={() =>
                          confirm({
                            title: `Remove ${target.role.name} from ${m.name}?`,
                            description: "They keep their base role and any other roles.",
                            confirmLabel: "Remove role",
                            destructive: true,
                            onConfirm: () => unassign.mutateAsync({ id: target.role.id, userId: m.id, name: m.name }),
                          })
                        }
                      >
                        <UserMinus />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              {data.pageCount > 1 && (
                <div className="flex items-center justify-between text-sm text-muted-foreground">
                  <span>
                    Page {data.page} of {data.pageCount} · {data.total} members
                  </span>
                  <div className="flex gap-1">
                    <Button variant="outline" size="icon-sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                      <ChevronLeft />
                    </Button>
                    <Button variant="outline" size="icon-sm" aria-label="Next page" disabled={page >= data.pageCount} onClick={() => setPage((p) => p + 1)}>
                      <ChevronRight />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
