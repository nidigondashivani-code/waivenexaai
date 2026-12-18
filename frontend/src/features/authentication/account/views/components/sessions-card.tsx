import * as React from "react";
import { useRouter } from "@/shared/controllers/router";
import { Badge, Button, Skeleton } from "@wavenexa/ui";
import { Globe, LogOut, Monitor, Smartphone, Trash2 } from "lucide-react";
import { routes } from "@/config/routes";
import { useAuth } from "@/controllers/providers/auth-provider";
import type { Session } from "@/services/api/types";
import { ErrorState, SectionCard, TimeAgo, useConfirm } from "@/shared";
import { useAccountMutations, useMySessions } from "@/features/authentication/account/services/api";

/** "Chrome 131 on macOS" from a user agent (display only). */
export function describeAgent(ua: string | null) {
  if (!ua) return { label: "Unknown device", mobile: false };
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /OPR\//.test(ua)
      ? "Opera"
      : /Firefox\//.test(ua)
        ? "Firefox"
        : /Chrome\//.test(ua)
          ? "Chrome"
          : /Safari\//.test(ua)
            ? "Safari"
            : "Browser";
  const os = /Windows/.test(ua) ? "Windows" : /iPhone|iPad/.test(ua) ? "iOS" : /Mac OS X/.test(ua) ? "macOS" : /Android/.test(ua) ? "Android" : /Linux/.test(ua) ? "Linux" : "";
  return { label: os ? `${browser} on ${os}` : browser, mobile: /Mobile|Android|iPhone/.test(ua) };
}

/** Where the signed-in person is signed in, with sign-out per device or everywhere else. */
export function SessionsCard() {
  const router = useRouter();
  const { logout } = useAuth();
  const { data, isLoading, error, refetch } = useMySessions();
  const { revokeSession, revokeOthers } = useAccountMutations();
  const confirm = useConfirm();
  const others = data?.filter((s) => !s.current).length ?? 0;

  const revoke = async (s: Session) => {
    const r = await revokeSession.mutateAsync(s.id);
    if (r.current) {
      await logout();
      router.replace(routes.login);
    }
  };

  return (
    <SectionCard
      title="Where you're signed in"
      description="Devices currently signed in to your account. Sign out any you don't recognise."
      action={
        <Button
          size="sm"
          variant="outline"
          leftIcon={<LogOut />}
          disabled={others === 0}
          onClick={() =>
            confirm({
              title: `Sign out of ${others} other session${others === 1 ? "" : "s"}?`,
              description: "Everyone else using your account will need to sign in again. This device stays signed in.",
              confirmLabel: "Sign out others",
              onConfirm: () => revokeOthers.mutateAsync(),
            })
          }
        >
          Sign out others
        </Button>
      }
    >
      {isLoading ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-14" />
          <Skeleton className="h-14" />
        </div>
      ) : error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <ul className="divide-y divide-border">
          {data!.map((s) => {
            const agent = describeAgent(s.userAgent);
            return (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-muted text-muted-foreground">
                  {agent.mobile ? <Smartphone className="size-4" aria-hidden /> : <Monitor className="size-4" aria-hidden />}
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
                        <Globe className="size-3" aria-hidden />
                        {s.ip}
                      </span>
                    )}
                    <span>
                      Active <TimeAgo value={s.lastUsedAt} />
                    </span>
                    <span>· {s.rememberMe ? "Remembered" : "Browser session"}</span>
                  </div>
                </div>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={s.current ? "Sign out of this device" : `Sign out ${agent.label}`}
                  onClick={() =>
                    confirm({
                      title: s.current ? "Sign out of this device?" : `Sign out ${agent.label}?`,
                      description: s.current ? "You'll return to the sign-in page." : "That device will need to sign in again.",
                      confirmLabel: "Sign out",
                      destructive: !s.current,
                      onConfirm: () => revoke(s),
                    })
                  }
                >
                  <Trash2 />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </SectionCard>
  );
}
