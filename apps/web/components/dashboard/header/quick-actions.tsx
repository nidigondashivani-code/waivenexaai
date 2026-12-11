"use client";

import Link from "next/link";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, SimpleTooltip } from "@wavenexa/ui-components";
import { KeyRound, Mail, Network, Plug, Plus, UserPlus, UsersRound } from "lucide-react";
import { routes } from "@/config/routes";
import { useOrg } from "@/foundation/shared/hooks/use-organization";

export const QUICK_ACTIONS = [
  { label: "Create user", href: `${routes.users}?action=create`, icon: UserPlus, permission: "member:invite" },
  { label: "Invite user", href: `${routes.users}?action=invite`, icon: Mail, permission: "member:invite" },
  { label: "Create department", href: `${routes.departments}?action=create`, icon: Network, permission: "department:create" },
  { label: "Create team", href: `${routes.teams}?action=create`, icon: UsersRound, permission: "team:create" },
  { label: "Generate API key", href: `${routes.apiKeys}?action=create`, icon: KeyRound, permission: "apikey:create" },
  { label: "Connect integration", href: routes.integrations, icon: Plug, permission: "integration:manage" },
] as const;

export function QuickActions() {
  const { permissions } = useOrg();
  const actions = QUICK_ACTIONS.filter((a) => permissions.has(a.permission));
  if (actions.length === 0) return null;
  return (
    <DropdownMenu>
      <SimpleTooltip content="Quick actions">
        <DropdownMenuTrigger asChild>
          <Button size="icon-sm" className="rounded-full" aria-label="Quick actions">
            <Plus />
          </Button>
        </DropdownMenuTrigger>
      </SimpleTooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuLabel>Quick actions</DropdownMenuLabel>
        {actions.map((a) => (
          <DropdownMenuItem key={a.label} asChild>
            <Link href={a.href}>
              <a.icon />
              {a.label}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
