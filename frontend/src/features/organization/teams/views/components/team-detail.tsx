import * as React from "react";
import { Badge, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { Crown, Pencil, UserMinus, UserPlus, Users } from "lucide-react";
import { Can, ErrorState, KeyValue, MemberMultiPicker, ROLE_LABELS, StatusBadge, TimeAgo, UserCell, formatDateTime, useCan, useConfirm, useNeutralTone } from "@/shared";
import { useTeam, useTeamMutations } from "@/features/organization/teams/services/api";
import type { Team } from "@/features/organization/teams/models/types";

/** Detail drawer: summary, manager and member management (add / remove) with team:update. */
export function TeamDetailSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (t: Team) => void }) {
  const neutral = useNeutralTone();
  const { data, isLoading, error, refetch } = useTeam(id);
  const { addMembers, removeMember } = useTeamMutations();
  const canEdit = useCan("team:update");
  const confirm = useConfirm();
  const [adding, setAdding] = React.useState<string[]>([]);

  React.useEffect(() => setAdding([]), [id]);
  const existing = new Set(data?.members.map((m) => m.id) ?? []);
  const toAdd = adding.filter((u) => !existing.has(u));

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{data?.name ?? "Team"}</SheetTitle>
          <SheetDescription>{data?.description || "No description"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3" aria-busy="true">
              <Skeleton className="h-20" />
              <Skeleton className="h-40" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              <KeyValue
                items={[
                  { label: "Manager", value: <UserCell user={data.manager} /> },
                  { label: "Department", value: data.department?.name ?? <span className="text-muted-foreground">None</span> },
                  { label: "Members", value: data.memberCount },
                  { label: "Created", value: formatDateTime(data.createdAt) },
                  { label: "Updated", value: <TimeAgo value={data.updatedAt} /> },
                ]}
              />

              <section aria-labelledby="team-members" className="grid gap-3">
                <h3 id="team-members" className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="size-4 text-muted-foreground" aria-hidden /> Members
                  <Badge variant="secondary" size="sm">
                    {data.members.length}
                  </Badge>
                </h3>

                {canEdit && (
                  <div className="grid gap-2 rounded-xl border border-dashed border-border p-3">
                    <MemberMultiPicker value={adding} onChange={setAdding} placeholder="Add people to this team" aria-label="People to add" />
                    {toAdd.length > 0 && (
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setAdding([])}>
                          Clear
                        </Button>
                        <Button
                          size="sm"
                          leftIcon={<UserPlus />}
                          loading={addMembers.isPending}
                          onClick={() => addMembers.mutate({ id: data.id, userIds: toAdd }, { onSuccess: () => setAdding([]) })}
                        >
                          Add {toAdd.length === 1 ? "member" : `${toAdd.length} members`}
                        </Button>
                      </div>
                    )}
                  </div>
                )}

                {data.members.length === 0 ? (
                  <p className="rounded-xl bg-muted/40 p-4 text-center text-sm text-muted-foreground">No members yet.</p>
                ) : (
                  <ul className="grid divide-y divide-border rounded-xl border border-border">
                    {data.members.map((m) => (
                      <li key={m.id} className="flex items-center gap-3 px-3 py-2.5">
                        <UserCell user={m} subtitle={m.jobTitle ?? m.email} className="flex-1" />
                        {m.isManager && (
                          <Badge variant={neutral ? "secondary" : "soft"} size="sm">
                            <Crown aria-hidden /> Manager
                          </Badge>
                        )}
                        {m.role && !m.isManager && (
                          <span className="hidden text-xs text-muted-foreground sm:inline">{ROLE_LABELS[m.role]}</span>
                        )}
                        {m.status && m.status !== "ACTIVE" && <StatusBadge status={m.status} />}
                        {canEdit && !m.isManager && (
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`Remove ${m.name} from the team`}
                            onClick={() =>
                              confirm({
                                title: `Remove ${m.name}?`,
                                description: `${m.name} stays in the organization but leaves ${data.name}.`,
                                confirmLabel: "Remove",
                                destructive: true,
                                onConfirm: () => removeMember.mutateAsync({ id: data.id, userId: m.id, name: m.name }),
                              })
                            }
                          >
                            <UserMinus />
                          </Button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <Can permission="team:update">
                <Button variant="outline" leftIcon={<Pencil />} onClick={() => onEdit(data)}>
                  Edit team
                </Button>
              </Can>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
