"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Alert, Button, Checkbox, FormField, Input, Label, PasswordInput } from "@wavenexa/ui-components";
import { ArrowRight, Mail, Zap } from "lucide-react";
import { AuthHeading, AuthShell } from "@/components/auth-shell";
import { OAuthButtons } from "@/components/oauth-buttons";
import { authApi } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/client";
import { useAuth } from "@/lib/auth/auth-provider";
import { validateEmail } from "@/lib/validation";
import { oauthErrorMessage } from "@/lib/api/errors";


function Login() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next");
  const { establish, routeAfterAuth } = useAuth();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [rememberMe, setRememberMe] = React.useState(true);
  const [errors, setErrors] = React.useState<{ email?: string; password?: string; form?: string }>({});
  const [submitting, setSubmitting] = React.useState(false);

  const notice = params.get("reset") === "1" ? "Password updated. Sign in with your new password." : null;
  const oauthError = oauthErrorMessage(params.get("error"));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next_ = { email: validateEmail(email) ?? undefined, password: password ? undefined : "Enter your password." };
    if (next_.email || next_.password) return setErrors(next_);

    setSubmitting(true);
    setErrors({});
    try {
      const auth = await authApi.login({ email: email.trim().toLowerCase(), password, rememberMe });
      const me = await establish(auth);
      router.replace(routeAfterAuth(me, next));
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "EMAIL_NOT_VERIFIED") {
        const normalized = email.trim().toLowerCase();
        await authApi.resendOtp({ email: normalized }).catch(() => {});
        router.push(`/verify-email?email=${encodeURIComponent(normalized)}`);
        return;
      }
      setErrors({
        form:
          apiErr?.code === "INVALID_CREDENTIALS"
            ? "Incorrect email or password."
            : apiErr?.status === 429
              ? "Too many attempts. Please wait a minute and try again."
              : (apiErr?.message ?? "Something went wrong. Please try again."),
      });
      setPassword("");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <AuthHeading icon={<Zap />} kicker="Welcome back" title="Good to" highlight="see you." description="Pick up right where you left off." />
      <form noValidate onSubmit={onSubmit} className="grid gap-5">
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

export default function LoginPage() {
  return (
    <AuthShell>
      <React.Suspense>
        <Login />
      </React.Suspense>
    </AuthShell>
  );
}
