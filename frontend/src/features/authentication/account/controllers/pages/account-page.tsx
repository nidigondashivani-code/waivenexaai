import * as React from "react";
import { useSearchParams, Link } from "@/shared/controllers/router";
import { Avatar, Badge, Button, Card, EmptyState } from "@wavenexa/ui";
import { Building2, UserRound } from "lucide-react";
import { routes } from "@/config/routes";
import { useAuth } from "@/controllers/providers/auth-provider";
import { ErrorState, PageShell, PageSkeleton, ROLE_LABELS, SectionCard, type SystemRole } from "@/shared";
import { useAccountSecurity } from "@/features/authentication/account/services/api";
import { PasswordCard } from "@/features/authentication/account/views/components/password-card";
import { SessionsCard } from "@/features/authentication/account/views/components/sessions-card";
import { TwoFactorCard } from "@/features/authentication/account/views/components/two-factor-card";

/** Dashboard › My account: profile, organizations, password, two-factor authentication and sessions. */
export function AccountPage() {
  const { status, user, memberships } = useAuth();
  const security = useAccountSecurity();

  // Older links used `?tab=security|sessions`; scroll to that section once it has rendered.
  const section = useSearchParams().get("tab");
  React.useEffect(() => {
    if ((section === "security" || section === "sessions") && !security.isLoading) {
      document.getElementById(section)?.scrollIntoView({ block: "start" });
    }
  }, [section, security.isLoading]);

  return (
    <PageShell
      title="My account"
      description="Your profile, sign-in security and the devices you're signed in on."
      icon={<UserRound />}
      className="max-w-3xl"
    >
      {status !== "authenticated" || !user ? (
        <PageSkeleton cards={1} />
      ) : (
        <Card className="flex-row items-center gap-5">
          <Avatar name={user.name} src={user.avatarUrl ?? undefined} size="xl" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-2xl font-extrabold tracking-tight">{user.name}</h2>
            <p className="truncate text-sm text-muted-foreground">{user.email}</p>
          </div>
          <Badge variant={user.emailVerified ? "success" : "warning"} dot>
            {user.emailVerified ? "Verified" : "Unverified"}
          </Badge>
        </Card>
      )}

      <div id="security" className="grid scroll-mt-24 gap-6">
        {security.isLoading ? (
          <PageSkeleton cards={2} />
        ) : security.error ? (
          <ErrorState error={security.error} onRetry={() => security.refetch()} />
        ) : (
          <>
            <TwoFactorCard security={security.data!} />
            <PasswordCard security={security.data!} />
          </>
        )}
      </div>

      <div id="sessions" className="scroll-mt-24">
        <SessionsCard />
      </div>

      <SectionCard
        title="Organizations"
        description="Your role in each organization decides what you can do there."
        action={
          <Button asChild size="sm" variant="soft">
            <Link href={`${routes.onboarding}?new=1`}>New organization</Link>
          </Button>
        }
      >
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
                  {ROLE_LABELS[m.role as SystemRole] ?? m.role}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </SectionCard>
    </PageShell>
  );
}
