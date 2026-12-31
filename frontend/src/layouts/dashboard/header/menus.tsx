import { branding } from "@/config/branding";
import * as React from "react";
import { useRouter, Link } from "@/shared/controllers/router";
import {
  Avatar,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  IconTile,
  Kbd,
  Popover,
  PopoverContent,
  PopoverTrigger,
  SimpleTooltip,
} from "@wavenexa/ui";
import { BookOpen, Code2, Crown, DatabaseZap, ExternalLink, Grip, Keyboard, LifeBuoy, LogOut, MessageSquare, Settings, ShieldCheck, UserRound } from "lucide-react";
import { liveModules } from "@/config/modules";
import { routes } from "@/config/routes";
import { API_URL } from "@/services/api/client";
import { useAuth } from "@/controllers/providers/auth-provider";
import { SiteIcon } from "@/shared/views/icons";
import { useActiveOrganization } from "@/services/contexts/organization-context";
import { ROLE_LABELS, type SystemRole } from "@/shared/models/types";
import { APP_ROLE_LABELS } from "@/services/auth/roles";
import { isMockData } from "@/config/runtime";
import { useConfirm } from "@/shared/views/components/confirm-dialog";

/** Swagger UI of the Foundation API (served next to /api/v1). */
export const API_DOCS_URL = `${API_URL.replace(/\/api\/v\d+$/, "")}/docs`;

/** Launcher for the business modules built on this foundation. */
export function AppsLauncher() {
  return (
    <Popover>
      <SimpleTooltip content="Apps">
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label="Open apps">
            <Grip />
          </Button>
        </PopoverTrigger>
      </SimpleTooltip>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-1rem))] p-3">
        <p className="mb-2 px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{branding.name} apps</p>
        <div className="grid grid-cols-2 gap-1 min-[360px]:grid-cols-3">
          {liveModules().map((m) => (
            <Link
              key={m.id}
              href={m.dashboardPath!}
              className="flex flex-col items-center gap-1.5 rounded-xl p-2.5 text-center transition-[background-color,transform] duration-150 ease-(--ease-standard) hover:bg-muted focus-visible:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 motion-safe:hover:-translate-y-0.5 motion-safe:active:scale-95"
            >
              <IconTile size="sm">
                <SiteIcon name={m.icon} />
              </IconTile>
              <span className="text-2xs font-semibold leading-tight">{m.name}</span>
            </Link>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const SHORTCUTS: [string, string[]][] = [
  ["Search everything", ["Ctrl / ⌘", "K"]],
  ["Toggle sidebar", ["Ctrl / ⌘", "B"]],
  ["Open assistant", ["Ctrl / ⌘", "J"]],
  ["Close dialogs", ["Esc"]],
];

export function HelpMenu() {
  const [shortcuts, setShortcuts] = React.useState(false);
  return (
    <>
      <DropdownMenu>
        <SimpleTooltip content="Help">
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon-sm" aria-label="Help center">
              <LifeBuoy />
            </Button>
          </DropdownMenuTrigger>
        </SimpleTooltip>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuLabel>Help center</DropdownMenuLabel>
          <DropdownMenuItem asChild>
            <Link href={routes.developer}>
              <BookOpen />
              Documentation
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <a href={API_DOCS_URL} target="_blank" rel="noreferrer">
              <Code2 />
              API reference
              <ExternalLink className="ml-auto size-3.5 text-muted-foreground" />
            </a>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setShortcuts(true)}>
            <Keyboard />
            Keyboard shortcuts
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <a href="mailto:support@waivenexa.ai">
              <MessageSquare />
              Contact support
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={shortcuts} onOpenChange={setShortcuts}>
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle>Keyboard shortcuts</DialogTitle>
            <DialogDescription>Work faster across the platform.</DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2">
            {SHORTCUTS.map(([label, keys]) => (
              <li key={label} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-sm">
                <span>{label}</span>
                <span className="flex gap-1">
                  {keys.map((k) => (
                    <Kbd key={k}>{k}</Kbd>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function UserMenu() {
  const router = useRouter();
  const { user, logout } = useAuth();
  const { active } = useActiveOrganization();
  const confirm = useConfirm();
  if (!user) return null;
  const superAdmin = user.appRole === "SUPER_ADMIN";
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="rounded-full" aria-label={`Account menu for ${user.name}`}>
          <Avatar name={user.name} src={user.avatarUrl ?? undefined} size="sm" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-[min(16rem,calc(100vw-1rem))]">
        <DropdownMenuLabel className="font-normal">
          <span className="block truncate text-sm font-semibold text-foreground">{user.name}</span>
          <span className="block truncate text-xs text-muted-foreground">{user.email}</span>
          <span className="mt-1 flex items-center gap-1 text-2xs text-muted-foreground">
            {superAdmin && <Crown className="size-3 text-amber-500" aria-hidden />}
            {superAdmin ? APP_ROLE_LABELS.SUPER_ADMIN : (ROLE_LABELS[active.role as SystemRole] ?? active.role)} · {active.organization.name}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href={routes.account}>
            <UserRound />
            My account
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={`${routes.account}#security`}>
            <ShieldCheck />
            Password &amp; 2FA
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link href={routes.settings}>
            <Settings />
            Organization settings
          </Link>
        </DropdownMenuItem>
        {isMockData && (
          <DropdownMenuItem
            onSelect={() =>
              confirm({
                title: "Reset demo data?",
                description: "Every change you made (users, roles, files, settings …) is discarded and the sample data is restored. You stay signed in.",
                confirmLabel: "Reset data",
                destructive: true,
                onConfirm: async () => {
                  const { resetMockDb } = await import("@/services/mock");
                  resetMockDb();
                  window.location.reload();
                },
              })
            }
          >
            <DatabaseZap />
            Reset demo data
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem
          variant="destructive"
          onSelect={async () => {
            await logout();
            router.replace(routes.login);
          }}
        >
          <LogOut />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
