"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, Checkbox, FormField, Input, Label, PasswordInput } from "@wavenexa/ui-components";
import { ArrowRight, Mail, Zap } from "lucide-react";
import { AuthHeading } from "@/components/auth/auth-shell";
import { authApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-provider";
import { validateEmail } from "@/lib/validation";
import { oauthErrorMessage } from "@/lib/api/errors";
import { AuthFormSkeleton, PanelSkeleton } from "@/components/lazy";

/*
 * Lazy pieces of the sign-in page. Only one of DemoAccounts / OAuthButtons is ever shown (it depends on
 * the auth provider), and the two-step screen only for accounts with 2FA, so none of them is in the
 * first download of /login.
 */
const MfaStep = dynamic(() => import("@/components/auth/mfa-step").then((m) => m.MfaStep), {
  loading: () => <AuthFormSkeleton fields={1} label="Loading two-step verification" />,
});
const DemoAccounts = dynamic(() => import("@/components/auth/demo-accounts").then((m) => m.DemoAccounts), {
  loading: () => <PanelSkeleton rows={3} className="mt-6" label="Loading demo accounts" />,
});
const OAuthButtons = dynamic(() => import("@/components/auth/oauth-buttons").then((m) => m.OAuthButtons), {
  loading: () => <PanelSkeleton rows={1} className="mt-6" label="Loading sign-in options" />,
});

function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { signIn, establish, routeAfterAuth, provider } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [rememberMe, setRememberMe] = React.useState(true);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);
  // Second step for accounts with two-factor authentication (password or OAuth already verified).
  const [mfaToken, setMfaToken] = React.useState<string | null>(null);

  // OAuth sign-ins of 2FA accounts land here with ?mfa=<token>: keep it in memory and clean the URL.
  React.useEffect(() => {
    const token = params.get("mfa");
    if (!token) return;
    setMfaToken(token);
    const rest = new URLSearchParams(params.toString());
    rest.delete("mfa");
    rest.delete("provider");
    const qs = rest.toString();
    router.replace(qs ? `/login?${qs}` : "/login");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const notice = params.get("reset") === "1" ? "Password updated. Sign in with your new password." : null;
  const oauthError = oauthErrorMessage(params.get("error"));

  async function submit(credentials: { email: string; password: string }) {
    const next_ = { email: validateEmail(credentials.email) ?? undefined, password: credentials.password ? undefined : "Enter your password." };
    if (next_.email || next_.password) return setErrors(next_);

    setSubmitting(true);
    setErrors({});
    try {
      const result = await signIn({ email: credentials.email.trim().toLowerCase(), password: credentials.password, rememberMe });
      if (result.status === "mfa-required") {
        setPassword("");
        setMfaToken(result.challenge.mfaToken);
        return;
      }
      router.replace(routeAfterAuth(result.me, next));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "EMAIL_NOT_VERIFIED") {
        const normalized = credentials.email.trim().toLowerCase();
        await authApi.resendOtp({ email: normalized }).catch(() => {});
        router.push(`/verify-email?email=${encodeURIComponent(normalized)}`);
        return;
      }
      setErrors({
        form:
          apiErr?.code === "INVALID_CREDENTIALS"
            ? "Incorrect email or password."
            : apiErr?.code === "ACCOUNT_DISABLED"
              ? apiErr.message
              : apiErr?.status === 429
                ? "Too many attempts. Please wait a minute and try again."
                : (apiErr?.message ?? "Something went wrong. Please try again."),
      });
      setPassword("");
    } finally {
      setSubmitting(false);
    }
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
          const me = await establish(auth);
          router.replace(routeAfterAuth(me, next));
        }}
      />
    );
  }

  return (
    <>
      <AuthHeading icon={<Zap />} kicker="Welcome back" title="Good to" highlight="see you." description="Pick up right where you left off." />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit({ email, password });
        }}
        className="grid gap-5"
      >
        {notice && <Alert variant="success" title={notice} />}
        {oauthError && <Alert variant="destructive" title={oauthError} />}
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Work email" error={errors.email} required>
          <Input
            type="email"
            autoComplete="email"
            placeholder="you@company.com"
            startAdornment={<Mail />}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoFocus
          />
        </FormField>
        <FormField
          label="Password"
          error={errors.password}
          required
          labelAction={
            <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="text-xs font-semibold text-primary hover:underline">
              Forgot password?
            </Link>
          }
        >
          <PasswordInput placeholder="Your password" value={password} onChange={(e) => setPassword(e.target.value)} />
        </FormField>
        <div className="flex items-center gap-2.5">
          <Checkbox id="remember" checked={rememberMe} onCheckedChange={(v) => setRememberMe(v === true)} />
          <Label htmlFor="remember" className="font-normal text-muted-foreground">
            Remember me for 30 days
          </Label>
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} rightIcon={<ArrowRight />}>
          Sign in
        </Button>
      </form>
      {provider === "mock" ? (
        <DemoAccounts
          disabled={submitting}
          onPick={(account) => {
            setEmail(account.email);
            setPassword(account.password);
            void submit(account);
          }}
        />
      ) : (
        <OAuthButtons />
      )}
      <p className="mt-8 text-center text-sm text-muted-foreground">
        New to WaveNexa?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </>
  );
}


export default function LoginPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={2} />}>
      <Login />
    </React.Suspense>
  );
}
