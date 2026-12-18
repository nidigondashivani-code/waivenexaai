import * as React from "react";
import {
  Badge,
  Button,
  Card,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  SearchInput,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@wavenexa/ui";
import { Archive, ArchiveRestore, Boxes, Eye, MoreHorizontal, Pencil, Plus, Trash2, Users } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { EmptyCard, ErrorState, PageShell, TimeAgo, useActionParam, useCan, useConfirm, useDebouncedValue, useIdParam, lazyOverlay } from "@/shared";
import { useWorkspaceMutations, useWorkspaces } from "@/features/organization/workspaces/services/api";
import type { Workspace, WorkspaceStatus } from "@/features/organization/workspaces/models/types";
import { WorkspaceGlyph } from "@/features/organization/workspaces/views/components/workspace-glyph";

const WorkspaceFormDrawer = lazyOverlay(() => import("@/features/organization/workspaces/views/components/workspace-form").then((m) => m.WorkspaceFormDrawer), (p) => p.open);
const WorkspaceDetailSheet = lazyOverlay(() => import("@/features/organization/workspaces/views/components/workspace-detail").then((m) => m.WorkspaceDetailSheet), (p) => !!p.id);

function WorkspaceCard({ w, onOpen, onEdit }: { w: Workspace; onOpen: () => void; onEdit: () => void }) {
  const m = useWorkspaceMutations();
  const confirm = useConfirm();
  const canUpdate = useCan("workspace:update");
  const canDelete = useCan("workspace:delete");
  const archived = w.status === "ARCHIVED";
  return (
    <Card interactive padding="md" className="group relative h-full gap-4">
      <div className="flex items-start gap-3">
        <WorkspaceGlyph workspace={w} className={archived ? "grayscale" : undefined} />
        <div className="min-w-0 flex-1">
          <button type="button" onClick={onOpen} className="block max-w-full truncate text-left font-bold after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none">
            {w.name}
          </button>
          <p className="truncate font-mono text-xs text-muted-foreground">/{w.slug}</p>
        </div>
        {(canUpdate || canDelete) && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${w.name}`} className="relative z-10">
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-48">
              <DropdownMenuItem onSelect={onOpen}>
                <Eye /> Open
              </DropdownMenuItem>
              {canUpdate && (
                <DropdownMenuItem onSelect={onEdit}>
                  <Pencil /> Edit
                </DropdownMenuItem>
              )}
              {canUpdate &&
                (archived ? (
                  <DropdownMenuItem onSelect={() => m.restore.mutate(w)}>
                    <ArchiveRestore /> Restore
                  </DropdownMenuItem>
                ) : (
                  <DropdownMenuItem
                    onSelect={() =>
                      confirm({
                        title: `Archive ${w.name}?`,
                        description: "It disappears from the workspace switcher. Its members, settings and data are kept and you can restore it at any time.",
                        confirmLabel: "Archive",
                        onConfirm: () => m.archive.mutateAsync(w),
                      })
                    }
                  >
                    <Archive /> Archive
                  </DropdownMenuItem>
                ))}
              {canDelete && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() =>
                      confirm({
                        title: `Delete ${w.name} permanently?`,
                        description: "Its members and settings are deleted. Files stored in it stay in the organization, unassigned. This can't be undone.",
                        confirmLabel: "Delete workspace",
                        destructive: true,
                        typeToConfirm: w.slug,
                        onConfirm: () => m.remove.mutateAsync(w),
                      })
                    }
                  >
                    <Trash2 /> Delete
                  </DropdownMenuItem>
                </>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>
      <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{w.description || "No description"}</p>
      <div className="mt-auto flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Users className="size-3.5" aria-hidden /> {w.memberCount} {w.memberCount === 1 ? "member" : "members"}
        </span>
        {archived ? (
          <Badge variant="secondary" size="sm">
            Archived
          </Badge>
        ) : (
          <span>
            Created <TimeAgo value={w.createdAt} />
          </span>
        )}
      </div>
    </Card>
  );
}

/** Workspaces: card grid with search and active / archived tabs; create, edit, members and preferences. */
export function WorkspacesPage() {
  const [status, setStatus] = React.useState<WorkspaceStatus>("ACTIVE");
  const [search, setSearch] = React.useState("");
  const q = useDebouncedValue(search.trim(), 300);
  const { data, isLoading, isFetching, error, refetch } = useWorkspaces({ status, search: q || undefined });
  const canCreate = useCan("workspace:create");
  const [formOpen, setFormOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<Workspace | null>(null);
  const [detailId, setDetailId] = useIdParam();

  const openCreate = React.useCallback(() => {
    setEditing(null);
    setFormOpen(true);
  }, []);
  useActionParam("create", openCreate);

  const workspaces = data?.workspaces ?? [];

  return (
    <PageShell
      title="Workspaces"
      description="Separate teams, data and settings inside your organization."
      icon={<Boxes />}
      permission="workspace:read"
      actions={
        canCreate && (
          <Button leftIcon={<Plus />} onClick={openCreate}>
            New workspace
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <Tabs value={status} onValueChange={(v) => setStatus(v as WorkspaceStatus)}>
          <TabsList>
            <TabsTrigger value="ACTIVE">Active</TabsTrigger>
            <TabsTrigger value="ARCHIVED">Archived</TabsTrigger>
          </TabsList>
        </Tabs>
        <SearchInput value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search workspaces" aria-label="Search workspaces" size="sm" wrapperClassName="sm:ml-auto sm:max-w-xs" />
        {isFetching && !isLoading && (
          <span className="text-xs text-muted-foreground" aria-live="polite">
            Updating…
          </span>
        )}
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true" aria-label="Loading workspaces">
          {Array.from({ length: 6 }, (_, i) => (
            <Card key={i} padding="md" className="gap-4">
              <div className="flex items-center gap-3">
                <Skeleton className="size-11 rounded-xl" />
                <div className="grid flex-1 gap-2">
                  <Skeleton className="h-4 w-32" />
                  <Skeleton className="h-3 w-20" />
                </div>
              </div>
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-3 w-24" />
            </Card>
          ))}
        </div>
      ) : error && !data ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : workspaces.length === 0 ? (
        <EmptyCard
          icon={<Boxes />}
          title={q ? "No workspaces match your search" : status === "ARCHIVED" ? "No archived workspaces" : "No workspaces yet"}
          description={q ? "Try a different name." : status === "ARCHIVED" ? "Archived workspaces show up here and can be restored." : "Create a workspace for each team, brand or region."}
          action={
            canCreate && !q && status === "ACTIVE" ? (
              <Button size="sm" leftIcon={<Plus />} onClick={openCreate}>
                Create a workspace
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {workspaces.map((w) => (
            <li key={w.id}>
              <WorkspaceCard
                w={w}
                onOpen={() => setDetailId(w.id)}
                onEdit={() => {
                  setEditing(w);
                  setFormOpen(true);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      <WorkspaceFormDrawer open={formOpen} onOpenChange={setFormOpen} workspace={editing} />
      <MountOnOpen open={!!detailId}>
        <WorkspaceDetailSheet id={detailId} onClose={() => setDetailId(null)} />
      </MountOnOpen>
    </PageShell>
  );
}
