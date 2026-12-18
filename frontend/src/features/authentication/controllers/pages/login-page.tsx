import * as React from "react";
import { useRouter, Link, dynamic } from "@/shared/controllers/router";
import { Alert, Button, Checkbox, FormField, Input, Label } from "@wavenexa/ui";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { OAuthButtons } from "@/features/authentication/views/components/oauth-buttons";
import { PanelSkeleton } from "@/shared/views/components/lazy";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { useAuth } from "@/controllers/providers/auth-provider";
import { useUrlParams } from "@/shared/services/hooks/use-url-params";
import { validateEmail } from "@/shared/services/utils/validation";
import { oauthErrorMessage, signInErrorMessage } from "@/services/api/errors";

// Only accounts with 2FA see this step, so it is not part of the first download.
const MfaStep = dynamic(() => import("@/features/authentication/views/components/mfa-step").then((m) => m.MfaStep), {
  loading: () => <PanelSkeleton rows={2} label="Loading two-step verification" />,
});

export default function LoginPage() {
  const router = useRouter();
  // Reads the query string the page was opened with (see src/shared/services/hooks/use-url-params.ts).
  const params = useUrlParams();
  const next = params.get("next");
  const { status, user, memberships, signIn, establish, routeAfterAuth } = useAuth();
  // The fields are uncontrolled: hydrating a controlled input resets it, wiping whatever was typed or
  // autofilled while the page loaded. `email` only mirrors the field for the forgot-password link.
  const [email, setEmail] = React.useState("");
  // Until React is listening, submitting would be a native form post (a full page reload).
  const [ready, setReady] = React.useState(false);
  const [rememberMe, setRememberMe] = React.useState(true);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);
  // State updates are async; the ref stops a second submit (double click, Enter + click) right away.
  const inFlight = React.useRef(false);
  const emailRef = React.useRef<HTMLInputElement>(null);
  const passwordRef = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    setReady(true);
    setEmail(emailRef.current?.value ?? "");
  }, []);
  // Second step for accounts with two-factor authentication (password or OAuth already verified).
  const [mfaToken, setMfaToken] = React.useState<string | null>(null);

  // OAuth sign-ins of 2FA accounts land here with ?mfa=<token>: keep it in memory and clean the URL.
  React.useEffect(() => {
    const rest = new URLSearchParams(window.location.search);
    const token = rest.get("mfa");
    if (!token) return;
    setMfaToken(token);
    rest.delete("mfa");
    rest.delete("provider");
    const qs = rest.toString();
    router.replace(qs ? `/login?${qs}` : "/login");
  }, [router]);

  // The one place that leaves this page: after a sign-in, or when a session already existed.
  React.useEffect(() => {
    if (status === "authenticated" && user) router.replace(routeAfterAuth({ user, memberships }, next));
  }, [status, user, memberships, next, router, routeAfterAuth]);

  const notice = params.get("reset") === "1" ? "Password updated. Sign in with your new password." : null;
  const oauthError = oauthErrorMessage(params.get("error"));

  async function submit() {
    if (inFlight.current) return;
    const email = emailRef.current?.value ?? "";
    const password = passwordRef.current?.value ?? "";
    const invalid = { email: validateEmail(email) ?? undefined, password: password ? undefined : "Enter your password." };
    if (invalid.email || invalid.password) return setErrors(invalid);

    const normalized = email.trim().toLowerCase();
    inFlight.current = true;
    setSubmitting(true);
    setErrors({});
    try {
      const result = await signIn({ email: normalized, password, rememberMe });
      // Signed in: stay busy until the effect above has navigated away.
      if (result.status === "signed-in") return;
      setMfaToken(result.challenge.mfaToken);
    } catch (err) {
      if (err instanceof ApiError && err.code === "EMAIL_NOT_VERIFIED") {
        await authApi.resendOtp({ email: normalized }).catch(() => {});
        router.push(`/verify-email?email=${encodeURIComponent(normalized)}`);
        return;
      }
      if (!(err instanceof ApiError)) console.error("[sign-in]", err);
      // Keep what they typed, so a typo or a dropped connection doesn't mean starting over.
      setErrors({ form: signInErrorMessage(err) });
      passwordRef.current?.focus();
    }
    inFlight.current = false;
    setSubmitting(false);
  }

  if (mfaToken) {
    return (
      <MfaStep
        token={mfaToken}
        onCancel={(message) => {
          setMfaToken(null);
          if (message) setErrors({ form: message });
        }}
        onSuccess={async (auth) => {
          await establish(auth);
        }}
      />
    );
  }

  return (
    <>
      <AuthHeading title="Sign in" description="Use your work email to continue to WaveNexa AI." />
      <form
        noValidate
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-5"
      >
        {notice && <Alert variant="success" title={notice} />}
        {oauthError && <Alert variant="destructive" title={oauthError} />}
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Email" error={errors.email}>
          <Input
            ref={emailRef}
            type="email"
            name="email"
            autoComplete="username"
            placeholder="you@company.com"
            size="lg"
            defaultValue={email || undefined}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
        </FormField>
        <FormField label="Password" error={errors.password}>
          <Input
            ref={passwordRef}
            type="password"
            name="password"
            autoComplete="current-password"
            size="lg"
          />
        </FormField>
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Checkbox id="remember" checked={rememberMe} onCheckedChange={(v) => setRememberMe(v === true)} />
            <Label htmlFor="remember" className="font-normal text-muted-foreground">
              Remember me
            </Label>
          </div>
          <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="text-sm font-semibold text-primary hover:underline">
            Forgot password?
          </Link>
        </div>
        <Button type="submit" size="lg" fullWidth disabled={!ready} loading={submitting}>
          Sign in
        </Button>
      </form>
      <OAuthButtons />
      <p className="mt-8 text-center text-sm text-muted-foreground">
        New to WaveNexa?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}
