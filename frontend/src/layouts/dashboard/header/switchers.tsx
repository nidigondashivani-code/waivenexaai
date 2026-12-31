import { Link } from "@/shared/controllers/router";
import {
  Avatar,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Skeleton,
} from "@wavenexa/ui";
import { Building2, Check, ChevronsUpDown, Layers, Plus, Settings2 } from "lucide-react";
import { routes } from "@/config/routes";
import { ROLE_LABELS, type SystemRole } from "@/shared/models/types";
import { useActiveOrganization } from "@/services/contexts/organization-context";
import { useActiveWorkspace } from "@/services/contexts/workspace-context";

/** Organization (tenant) switcher. The provider drops the previous organization's cached data. */
export function OrganizationSwitcher() {
  const { active, memberships, switchTo } = useActiveOrganization();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="group/switcher h-9 @max-2xl/bar:w-10 max-w-56 gap-2 px-2 data-[state=open]:bg-muted" aria-label={`Organization: ${active.organization.name}. Switch organization`}>
          <Avatar name={active.organization.name} shape="square" size="xs" />
          <span className="truncate @max-2xl/bar:hidden text-sm font-semibold">{active.organization.name}</span>
          <ChevronsUpDown className="@max-2xl/bar:hidden size-3.5 text-muted-foreground transition-transform duration-150 group-data-[state=open]/switcher:scale-110 group-data-[state=open]/switcher:text-foreground motion-reduce:transition-none" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[min(18rem,calc(100vw-1.5rem))]">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        {memberships.map((m) => (
          <DropdownMenuItem
            key={m.id}
            onSelect={() => switchTo(m.organization.id)}
          >
            <Avatar name={m.organization.name} shape="square" size="xs" />
            <span className="min-w-0 flex-1">
              <span className="block truncate">{m.organization.name}</span>
              <span className="block text-2xs text-muted-foreground">{ROLE_LABELS[m.role as SystemRole] ?? m.role}</span>
            </span>
            {m.organization.id === active.organization.id && <Check className="size-4 text-primary" aria-label="Current" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.organization}>
            <Building2 />
            Organization profile
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${routes.onboarding}?new=1`}>
            <Plus />
            New organization
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Workspace switcher: the workspace business modules scope their data to. */
export function WorkspaceSwitcher() {
  const { workspaces, active, switchTo, loading } = useActiveWorkspace();
  if (loading) return <Skeleton className="hidden h-8 w-32 md:block" />;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="group/switcher h-9 @max-2xl/bar:w-9 max-w-48 gap-2 px-2 data-[state=open]:bg-muted" aria-label={`Workspace: ${active?.name ?? "none"}. Switch workspace`}>
          <Layers className="size-4 text-muted-foreground transition-colors duration-150 group-data-[state=open]/switcher:text-primary" />
          <span className="truncate @max-2xl/bar:hidden text-sm">{active?.name ?? "No workspace"}</span>
          <ChevronsUpDown className="@max-2xl/bar:hidden size-3.5 text-muted-foreground transition-transform duration-150 group-data-[state=open]/switcher:scale-110 group-data-[state=open]/switcher:text-foreground motion-reduce:transition-none" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[min(16rem,calc(100vw-1.5rem))]">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        {workspaces.length === 0 && <p className="px-2 py-1.5 text-sm text-muted-foreground">No workspaces yet</p>}
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => switchTo(w.id)}>
            <span aria-hidden className="size-2 rounded-full bg-primary" />
            <span className="min-w-0 flex-1 truncate">{w.name}</span>
            {w.id === active?.id && <Check className="size-4 text-primary" aria-label="Current" />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.workspaces}>
            <Settings2 />
            Manage workspaces
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${routes.workspaces}?action=create`}>
            <Plus />
            New workspace
          </Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
