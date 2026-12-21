import * as React from "react";
import { useRouter, useSearchParams, Link } from "@/shared/controllers/router";
import { useQuery } from "@tanstack/react-query";
import { Alert, Button, FormField, Input, Skeleton } from "@wavenexa/ui";
import { ArrowRight, LogIn, MailCheck, UserPlus } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { NewPasswordField } from "@/features/authentication/views/components/password-field";
import { ApiError, request } from "@/services/api/client";
import type { AuthResponse, MeResponse } from "@/services/api/types";
import { useAuth } from "@/controllers/providers/auth-provider";
import { loginUrl, routes } from "@/config/routes";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

interface InvitationPreview {
  email: string;
  role: string;
  roleName: string;
  departmentName?: string | null;
  organization: { id: string; name: string; slug: string; logoUrl: string | null; primaryColor: string | null };
  invitedBy: { name: string } | null;
  expiresAt: string;
  accountExists: boolean;
}

type Organization = { id: string; name: string; slug: string };

/** Same key the dashboard's organization switcher uses: open the organization just joined. */
const ACTIVE_ORG_KEY = "wn_active_org";

const ERRORS: Record<string, { title: string; body: string }> = {
  INVITATION_INVALID: { title: "This invitation link is not valid", body: "It may have been revoked or mistyped. Ask your administrator to send a new invitation." },
  INVITATION_REVOKED: { title: "This invitation was revoked", body: "Ask your administrator to send a new invitation." },
  INVITATION_EXPIRED: { title: "This invitation has expired", body: "Invitations are valid for 7 days. Ask your administrator to resend it." },
  INVITATION_ACCEPTED: { title: "This invitation was already accepted", body: "Sign in to open the organization." },
};

function errorCode(e: unknown) {
  return e instanceof ApiError ? e.code : undefined;
}

function Invite() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token") ?? "";
  const { status, user, establish, reload, logout, routeAfterAuth } = useAuth();
  const [form, setForm] = React.useState({ name: "", password: "" });
  const [errors, setErrors] = React.useState<{ name?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const preview = useQuery({
    queryKey: ["invitation", token],
    queryFn: () => request<InvitationPreview>(`/invitations/preview?token=${encodeURIComponent(token)}`, { auth: false }),
    enabled: token.length >= 20,
    retry: false,
    staleTime: Infinity,
  });

  const enter = (org: Organization, me: MeResponse | null) => {
    try {
      localStorage.setItem(ACTIVE_ORG_KEY, org.id);
    } catch {
      // Storage unavailable: the dashboard falls back to the first organization.
    }
    router.replace(routeAfterAuth(me));
  };

  const fail = (e: unknown) => {
    const code = errorCode(e);
    if (code === "WEAK_PASSWORD" || code === "VALIDATION_FAILED") setErrors({ password: (e as Error).message });
    else setErrors({ form: (e as Error).message || "Something went wrong. Try again." });
  };

  const acceptExisting = async () => {
    setSubmitting(true);
    setErrors({});
    try {
      const res = await request<{ organization: Organization }>("/invitations/accept", { method: "POST", body: { token } });
      enter(res.organization, await reload());
    } catch (e) {
      fail(e);
      setSubmitting(false);
    }
  };

  const acceptNew = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: typeof errors = {};
    if (!form.name.trim()) next.name = "Enter your name";
    if (!form.password) next.password = "Choose a password";
    setErrors(next);
    if (Object.keys(next).length) return;
    setSubmitting(true);
    try {
      const res = await request<AuthResponse & { organization: Organization }>("/invitations/accept-new", {
        method: "POST",
        auth: false,
        body: { token, name: form.name.trim(), password: form.password },
      });
      enter(res.organization, await establish(res));
    } catch (err) {
      fail(err);
      setSubmitting(false);
    }
  };

  if (!token) {
    return <InvalidState title="Missing invitation link" body="Open the link from your invitation email. It contains a one-time token." />;
  }
  if (preview.isLoading || status === "loading") {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading invitation">
        <Skeleton className="h-10 w-2/3" />
        <Skeleton className="h-24" />
        <Skeleton className="h-11" />
      </div>
    );
  }
  if (preview.error || !preview.data) {
    const known = ERRORS[errorCode(preview.error) ?? ""] ?? ERRORS.INVITATION_INVALID!;
    return <InvalidState title={known.title} body={known.body} />;
  }

  const inv = preview.data;
  const here = `${routes.invite}?token=${encodeURIComponent(token)}`;
  const signedInAs = status === "authenticated" ? user?.email : null;
  const sameUser = signedInAs?.toLowerCase() === inv.email.toLowerCase();

  const summary = (
    <div className="mb-6 flex items-center gap-3 rounded-2xl border border-border bg-muted/30 p-4">
      {inv.organization.logoUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={inv.organization.logoUrl} alt="" className="size-11 rounded-xl border border-border bg-white object-contain p-1" />
      ) : (
        <span
          aria-hidden
          className="grid size-11 place-items-center rounded-xl text-lg font-bold text-white"
          style={{ background: inv.organization.primaryColor ?? "var(--color-primary)" }}
        >
          {inv.organization.name.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 text-sm">
        <p className="truncate font-semibold">{inv.organization.name}</p>
        <p className="text-muted-foreground">
          Join as <span className="font-medium text-foreground">{inv.roleName}</span>
          {inv.departmentName && (
            <>
              {" "}
              in <span className="font-medium text-foreground">{inv.departmentName}</span>
            </>
          )}
          {inv.invitedBy && <> · invited by {inv.invitedBy.name}</>}
        </p>
        <p className="truncate text-muted-foreground">{inv.email}</p>
      </div>
    </div>
  );

  return (
    <>
      <AuthHeading
        icon={<MailCheck />}
        kicker="Invitation"
        title="Join"
        highlight={inv.organization.name}
        description={inv.invitedBy ? `${inv.invitedBy.name} invited you to collaborate.` : "You have been invited to collaborate."}
      />
      {summary}
      {errors.form && (
        <Alert variant="destructive" className="mb-4" role="alert">
          {errors.form}
        </Alert>
      )}

      {inv.accountExists ? (
        sameUser ? (
          <Button className="w-full" size="lg" loading={submitting} rightIcon={<ArrowRight />} onClick={acceptExisting}>
            Accept invitation
          </Button>
        ) : signedInAs ? (
          <div className="grid gap-3">
            <Alert variant="warning">
              You are signed in as {signedInAs}. This invitation is for {inv.email}.
            </Alert>
            <Button
              className="w-full"
              size="lg"
              leftIcon={<LogIn />}
              onClick={async () => {
                await logout();
                router.push(loginUrl(here));
              }}
            >
              Sign in as {inv.email}
            </Button>
          </div>
        ) : (
          <div className="grid gap-3">
            <p className="text-sm text-muted-foreground">You already have an account. Sign in with {inv.email} to accept.</p>
            <Button asChild className="w-full" size="lg" leftIcon={<LogIn />}>
              <Link href={loginUrl(here)}>Sign in to accept</Link>
            </Button>
          </div>
        )
      ) : (
        <form onSubmit={acceptNew} noValidate className="grid gap-4">
          <FormField label="Email" htmlFor="invite-email" description="Invitations are tied to this address.">
            <Input id="invite-email" type="email" value={inv.email} readOnly disabled autoComplete="email" />
          </FormField>
          <FormField label="Full name" htmlFor="invite-name" error={errors.name} required>
            <Input
              id="invite-name"
              autoComplete="name"
              autoFocus
              value={form.name}
              aria-invalid={!!errors.name || undefined}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
            />
          </FormField>
          <NewPasswordField value={form.password} onChange={(password) => setForm((f) => ({ ...f, password }))} email={inv.email} name={form.name} error={errors.password} />
          <Button type="submit" className="w-full" size="lg" loading={submitting} leftIcon={<UserPlus />}>
            Create account and join
          </Button>
          <p className="text-center text-xs text-muted-foreground">
            Expires {new Date(inv.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}
          </p>
        </form>
      )}
    </>
  );
}

function InvalidState({ title, body }: { title: string; body: string }) {
  return (
    <>
      <AuthHeading icon={<MailCheck />} kicker="Invitation" title={title} description={body} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Button asChild variant="outline">
          <Link href={routes.login}>Sign in</Link>
        </Button>
        <Button asChild>
          <Link href={routes.dashboard}>Go to dashboard</Link>
        </Button>
      </div>
    </>
  );
}

export default function InvitePage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={3} />}>
      <Invite />
    </React.Suspense>
  );
}
