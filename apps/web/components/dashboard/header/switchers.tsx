"use client";

import Link from "next/link";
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
} from "@wavenexa/ui-components";
import { Building2, Check, ChevronsUpDown, Layers, Plus, Settings2 } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { routes } from "@/config/routes";
import { ROLE_LABELS, type SystemRole } from "@/foundation/shared/types";
import { useActiveOrganization } from "../organization-context";
import { useActiveWorkspace } from "../workspace-context";

/** Organization (tenant) switcher. Switching clears nothing: query keys are scoped by organization id. */
export function OrganizationSwitcher() {
  const { active, memberships, switchTo } = useActiveOrganization();
  const qc = useQueryClient();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="sm" className="h-9 max-w-56 gap-2 px-2" aria-label={`Organization: ${active.organization.name}. Switch organization`}>
          <Avatar name={active.organization.name} shape="square" size="xs" />
          <span className="hidden truncate text-sm font-semibold sm:inline">{active.organization.name}</span>
          <ChevronsUpDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        {memberships.map((m) => (
          <DropdownMenuItem
            key={m.id}
            onSelect={() => {
              switchTo(m.organization.id);
              void qc.invalidateQueries({ queryKey: [m.organization.id] });
            }}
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
        <Button variant="ghost" size="sm" className="hidden h-9 max-w-48 gap-2 px-2 md:inline-flex" aria-label={`Workspace: ${active?.name ?? "none"}. Switch workspace`}>
          <Layers className="size-4 text-muted-foreground" />
          <span className="truncate text-sm">{active?.name ?? "No workspace"}</span>
          <ChevronsUpDown className="size-3.5 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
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
