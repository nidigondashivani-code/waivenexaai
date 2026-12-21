import { AuthField } from "./AuthField";
import { Alert, Checkbox, Input, Label, PasswordInput } from "@wavenexa/ui";
import { Lock, Mail } from "lucide-react";
import { Link, dynamic } from "@/shared/controllers/router";
import { PanelSkeleton } from "@/shared/views/components/lazy";
import { BRAND_NAME } from "../constants";
import { useLoginForm, type LoginFormState } from "../hooks/use-login-form";
import { AuthCardHeader } from "./AuthCard";
import { SocialLoginButtons } from "./SocialLoginButtons";
import { SubmitButton } from "./SubmitButton";

// Only accounts with 2FA see this step, so it is not part of the first download.
const MfaStep = dynamic(() => import("@/features/authentication/views/components/mfa-step").then((m) => m.MfaStep), {
  loading: () => <PanelSkeleton rows={2} label="Loading two-step verification" />,
});

/** Front face of the authentication card: password sign-in, then the 2FA step for accounts that use it. */
export function LoginPanel() {
  const login = useLoginForm();
  if (login.mfaToken) {
    return (
      <MfaStep
        token={login.mfaToken}
        onCancel={login.cancelMfa}
        onSuccess={async (auth) => {
          await login.establish(auth);
        }}
      />
    );
  }
  return <LoginForm login={login} />;
}

/** Password sign-in. State and submission live in useLoginForm. */
export function LoginForm({ login }: { login: LoginFormState }) {
  const { email, errors, notice, oauthError } = login;
  return (
    <div>
      <AuthCardHeader title={`Welcome to ${BRAND_NAME}`} description="Sign in with your work email to continue." />
      <form
        key={login.formVersion}
        noValidate
        method="post"
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          void login.submit();
        }}
        className="grid gap-1"
      >
        {notice && <Alert variant="success" title={notice} />}
        {oauthError && <Alert variant="destructive" title={oauthError} />}
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <AuthField label="Email Address" error={errors.email}>
          <Input
            ref={login.emailRef}
            type="email"
            readOnly
            onFocus={(event) => { event.currentTarget.readOnly = false; }}
            inputMode="email"
            maxLength={254}
            autoComplete="off"
            placeholder="you@company.com"
            size="md"
            startAdornment={<Mail />}
            {...login.bind("email")}
          />
        </AuthField>
        <AuthField label="Password" error={errors.password}>
          <PasswordInput
            ref={login.passwordRef}
            {...login.bind("password")}
            readOnly
            onFocus={(event) => { event.currentTarget.readOnly = false; }}
            autoComplete="new-password"
            placeholder="Enter your password"
            maxLength={128}
            size="md"
            startAdornment={<Lock />}
          />
        </AuthField>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="flex items-center gap-2.5">
            <Checkbox id="remember" checked={login.rememberMe} onCheckedChange={(v) => login.setRememberMe(v === true)} />
            <Label htmlFor="remember" className="font-normal text-ink-600">
              Remember Me
            </Label>
          </div>
          <Link href={`/forgot-password${email ? `?email=${encodeURIComponent(email.trim())}` : ""}`} className="text-sm font-semibold text-primary hover:underline">
            Forgot Password?
          </Link>
        </div>
        <SubmitButton disabled={!login.ready} loading={login.submitting}>
          Sign In
        </SubmitButton>
      </form>
      <SocialLoginButtons />
      <p className="mt-4 text-center text-sm text-ink-600">
        New to {BRAND_NAME}?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create Account
        </Link>
      </p>
    </div>
  );
}
