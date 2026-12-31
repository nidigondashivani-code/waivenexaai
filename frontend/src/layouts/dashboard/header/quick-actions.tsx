import { Link } from "@/shared/controllers/router";
import { Button, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger, SimpleTooltip } from "@wavenexa/ui";
import { KeyRound, Mail, Network, Plug, Plus, UserPlus, UsersRound } from "lucide-react";
import { routes } from "@/config/routes";
import { useOrg } from "@/shared/services/hooks/use-organization";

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
          <Button size="icon-sm" className="group/qa rounded-full active:scale-95" aria-label="Quick actions">
            <Plus className="transition-transform duration-200 ease-(--ease-standard) group-data-[state=open]/qa:rotate-45 motion-reduce:transition-none" />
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
