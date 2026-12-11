"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardAction,
  CardDescription,
  CardHeader,
  CardTitle,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  Logo,
  Skeleton,
  ThemeToggle,
  toast,
} from "@wavenexa/ui-components";
import { Building2, Globe, LogOut, Monitor, ShieldAlert, Smartphone, Trash2 } from "lucide-react";
import { authApi } from "@/lib/api/auth";
import type { Session } from "@/lib/api/types";
import { useRequireAuth } from "@/lib/auth/auth-provider";

function describeAgent(ua: string | null) {
  if (!ua) return { label: "Unknown device", mobile: false };
  const browser = /Edg\//.test(ua) ? "Edge" : /Chrome\//.test(ua) ? "Chrome" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /iPhone|iPad/.test(ua) ? "iOS" : /Linux/.test(ua) ? "Linux" : "";
  return { label: os ? `${browser} on ${os}` : browser, mobile: /Mobile|Android|iPhone/.test(ua) };
}

const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
function ago(iso: string) {
  const mins = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (Math.abs(mins) < 60) return relative.format(mins, "minute");
  const hours = Math.round(mins / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/** Signed-in landing page with profile, organizations and session management (until the dashboard ships). */
export default function AccountPage() {
  const router = useRouter();
  const { status, user, memberships, logout } = useRequireAuth();
  const [sessions, setSessions] = React.useState<Session[] | null>(null);
  const [busy, setBusy] = React.useState<string | null>(null);

  const load = React.useCallback(() => {
    authApi
      .sessions()
      .then((r) => setSessions(r.sessions))
      .catch(() => setSessions([]));
  }, []);

  React.useEffect(() => {
    if (status === "authenticated") load();
  }, [status, load]);

  async function revoke(session: Session) {
    setBusy(session.id);
    try {
      const r = await authApi.revokeSession(session.id);
      if (r.current) {
        await logout();
        router.replace("/login");
        return;
      }
      toast.success("Session signed out");
      load();
    } catch {
      toast.error("Couldn't sign out that session.");
    } finally {
      setBusy(null);
    }
  }

  async function revokeOthers() {
    setBusy("others");
    try {
      const r = await authApi.revokeOtherSessions();
      toast.success(`Signed out of ${r.revokedCount} other session${r.revokedCount === 1 ? "" : "s"}`);
      load();
    } catch {
      toast.error("Couldn't sign out other sessions.");
    } finally {
      setBusy(null);
    }
  }

  const others = sessions?.filter((s) => !s.current).length ?? 0;

  return (
    <div className="min-h-svh bg-background bg-mesh">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Logo size="sm" />
        <div className="flex items-center gap-2">
          <ThemeToggle />
          <Button
            variant="outline"
            size="sm"
            leftIcon={<LogOut />}
            onClick={async () => {
              await logout();
              router.replace("/login");
            }}
          >
            Sign out
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-3xl gap-6 px-4 py-8 sm:px-8">
        {status !== "authenticated" || !user ? (
          <Skeleton className="h-28 w-full rounded-2xl" />
        ) : (
          <Card className="flex-row items-center gap-5">
            <Avatar name={user.name} src={user.avatarUrl ?? undefined} size="xl" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-extrabold tracking-tight">{user.name}</h1>
              <p className="truncate text-sm text-muted-foreground">{user.email}</p>
            </div>
            <Badge variant={user.emailVerified ? "success" : "warning"} dot>
              {user.emailVerified ? "Verified" : "Unverified"}
            </Badge>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Organizations</CardTitle>
            <CardDescription>Your role in each organization decides what you can do there.</CardDescription>
            <CardAction>
              <Button asChild size="sm" variant="soft">
                <Link href="/onboarding/organization">New organization</Link>
              </Button>
            </CardAction>
          </CardHeader>
          {memberships.length === 0 ? (
            <EmptyState icon={<Building2 />} title="No organizations yet" description="Create one to start inviting your team." />
          ) : (
            <ul className="divide-y divide-border">
              {memberships.map((m) => (
                <li key={m.id} className="flex items-center gap-3 py-3">
                  <Avatar name={m.organization.name} shape="square" size="sm" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">{m.organization.name}</div>
                    <div className="font-mono text-2xs text-muted-foreground">{m.organization.slug}</div>
                  </div>
                  <Badge variant={m.role === "OWNER" ? "default" : "secondary"} size="sm">
                    {m.role.toLowerCase()}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Active sessions</CardTitle>
            <CardDescription>Devices currently signed in to your account. Sign out any you don&apos;t recognise.</CardDescription>
            <CardAction>
              <Dialog>
                <DialogTrigger asChild>
                  <Button size="sm" variant="outline" disabled={others === 0}>
                    Sign out others
                  </Button>
                </DialogTrigger>
                <DialogContent size="sm" showClose={false}>
                  <DialogIcon tone="warning">
                    <ShieldAlert />
                  </DialogIcon>
                  <DialogHeader className="pr-0">
                    <DialogTitle>Sign out of {others} other session{others === 1 ? "" : "s"}?</DialogTitle>
                    <DialogDescription>Everyone else using your account will need to sign in again. This device stays signed in.</DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button onClick={revokeOthers} loading={busy === "others"}>
                        Sign out others
                      </Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
            </CardAction>
          </CardHeader>
          {sessions === null ? (
            <div className="grid gap-3">
              <Skeleton className="h-14" />
              <Skeleton className="h-14" />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {sessions.map((s) => {
                const agent = describeAgent(s.userAgent);
                return (
                  <li key={s.id} className="flex items-center gap-3 py-3">
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                      {agent.mobile ? <Smartphone className="size-4" /> : <Monitor className="size-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 font-semibold">
                        <span className="truncate">{agent.label}</span>
                        {s.current && (
                          <Badge variant="success" size="sm" dot>
                            This device
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {s.ip && (
                          <span className="inline-flex items-center gap-1">
                            <Globe className="size-3" />
                            {s.ip}
                          </span>
                        )}
                        <span>Active {ago(s.lastUsedAt)}</span>
                        <span>· {s.rememberMe ? "Remembered" : "Browser session"}</span>
                      </div>
                    </div>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={s.current ? "Sign out of this device" : "Sign out session"}
                      loading={busy === s.id}
                      onClick={() => revoke(s)}
                    >
                      {busy === s.id ? null : <Trash2 />}
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </main>
    </div>
  );
}
