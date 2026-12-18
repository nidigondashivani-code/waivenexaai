import * as React from "react";
import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { Pencil, Users } from "lucide-react";
import { Can, ErrorState, KeyValue, MemberMultiPicker, TimeAgo, UserCell, formatDateTime, useCan } from "@/shared";
import { useDepartment, useDepartmentMutations } from "@/features/organization/departments/services/api";
import type { Department } from "@/features/organization/departments/models/types";

/** Detail drawer: summary, head and the member list (editable with department:update). */
export function DepartmentDetailSheet({ id, onClose, onEdit }: { id: string | null; onClose: () => void; onEdit: (d: Department) => void }) {
  const { data, isLoading, error, refetch } = useDepartment(id);
  const { setMembers } = useDepartmentMutations();
  const canEdit = useCan("department:update");
  const [draft, setDraft] = React.useState<string[] | null>(null);

  React.useEffect(() => setDraft(null), [id]);
  const memberIds = draft ?? data?.members.map((m) => m.id) ?? [];
  const dirty = draft !== null;

  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{data?.name ?? "Department"}</SheetTitle>
          <SheetDescription>{data?.description || "No description"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-20" />
              <Skeleton className="h-40" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              <KeyValue
                items={[
                  { label: "Head", value: <UserCell user={data.head} /> },
                  { label: "Members", value: data.memberCount },
                  { label: "Teams", value: data.teamCount },
                  { label: "Created", value: formatDateTime(data.createdAt) },
                  { label: "Updated", value: <TimeAgo value={data.updatedAt} /> },
                ]}
              />
              <section aria-labelledby="dept-members" className="grid gap-3">
                <h3 id="dept-members" className="flex items-center gap-2 text-sm font-semibold">
                  <Users className="size-4 text-muted-foreground" aria-hidden /> Members
                </h3>
                {canEdit ? (
                  <>
                    <MemberMultiPicker value={memberIds} onChange={setDraft} aria-label="Department members" />
                    {dirty && (
                      <div className="flex justify-end gap-2">
                        <Button variant="ghost" size="sm" onClick={() => setDraft(null)}>
                          Reset
                        </Button>
                        <Button
                          size="sm"
                          loading={setMembers.isPending}
                          onClick={() => setMembers.mutate({ id: data.id, userIds: memberIds }, { onSuccess: () => setDraft(null) })}
                        >
                          Save members
                        </Button>
                      </div>
                    )}
                  </>
                ) : data.members.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No members yet.</p>
                ) : (
                  <ul className="grid gap-2">
                    {data.members.map((m) => (
                      <li key={m.id}>
                        <UserCell user={m} subtitle={m.email} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <Can permission="department:update">
                <Button variant="outline" leftIcon={<Pencil />} onClick={() => onEdit(data)}>
                  Edit department
                </Button>
              </Can>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
