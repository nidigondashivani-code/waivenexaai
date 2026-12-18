import { Alert, Checkbox, FormField, Input, Label, PasswordInput } from "@wavenexa/ui";
import { Lock, Mail } from "lucide-react";
import { Link } from "@/shared/controllers/router";
import { BRAND_NAME } from "../constants";
import { useAutoFocus } from "../hooks/use-auto-focus";
import type { LoginFormState } from "../hooks/use-login-form";
import { AuthCardHeader } from "./AuthCard";
import { SocialLoginButtons } from "./SocialLoginButtons";
import { SubmitButton } from "./SubmitButton";

/** Password sign-in. State and submission live in useLoginForm. */
export function LoginForm({ login }: { login: LoginFormState }) {
  const autoFocus = useAutoFocus();
  const { email, errors, notice, oauthError } = login;
  return (
    <div className="animate-in fade-in-0 duration-300">
      <AuthCardHeader title={`Welcome to ${BRAND_NAME}`} description="Sign in with your work email to continue." />
      <form
        noValidate
        method="post"
        onSubmit={(e) => {
          e.preventDefault();
          void login.submit();
        }}
        className="grid gap-4"
      >
        {notice && <Alert variant="success" title={notice} />}
        {oauthError && <Alert variant="destructive" title={oauthError} />}
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Email" error={errors.email}>
          <Input
            ref={login.emailRef}
            type="email"
            name="email"
            autoComplete="username"
            placeholder="you@company.com"
            size="lg"
            startAdornment={<Mail />}
            defaultValue={email || undefined}
            onChange={(e) => login.setEmail(e.target.value)}
            autoFocus={autoFocus}
          />
        </FormField>
        <FormField label="Password" error={errors.password}>
          <PasswordInput
            ref={login.passwordRef}
            name="password"
            autoComplete="current-password"
            placeholder="Enter your password"
            size="lg"
            startAdornment={<Lock />}
          />
        </FormField>
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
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
      <p className="mt-6 text-center text-sm text-ink-600">
        New to {BRAND_NAME}?{" "}
        <Link href="/register" className="font-semibold text-primary hover:underline">
          Create Account
        </Link>
      </p>
    </div>
  );
}
