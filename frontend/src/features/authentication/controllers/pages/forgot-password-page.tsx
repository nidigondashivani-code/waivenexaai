import * as React from "react";
import { useSearchParams, Link } from "@/shared/controllers/router";
import { Alert, Button, FormField, IconTile, Input, SwitchTransition } from "@wavenexa/ui";
import { ChevronLeft, KeyRound, Mail } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { validateEmail } from "@/shared/services/utils/validation";
import { isMockAuth } from "@/config/runtime";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

function ForgotPassword() {
  const params = useSearchParams();
  const [email, setEmail] = React.useState(params.get("email") ?? "");
  const [error, setError] = React.useState<string | null>(null);
  const [requested, setRequested] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateEmail(email);
    if (invalid) return setError(invalid);
    setSubmitting(true);
    setError(null);
    try {
      await authApi.forgotPassword({ email: email.trim().toLowerCase() });
      setRequested(true);
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429 ? "Too many requests. Please wait a minute." : err instanceof ApiError && err.code === "MAIL_UNAVAILABLE" ? "Email service unavailable. Please try again later." : "Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Button asChild variant="link" size="sm" className="-mt-2 mb-6 text-muted-foreground">
        <Link href="/login">
          <ChevronLeft /> Back to sign in
        </Link>
      </Button>
      <SwitchTransition presenceKey={requested ? "requested" : "form"}>
        {requested ? (
          <div className="text-center">
            <IconTile size="xl" tone="primary" className="mx-auto mb-6">
              <Mail />
            </IconTile>
            <h2 className="text-3xl font-extrabold tracking-tight">Reset request received</h2>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Reset links are only sent to registered addresses. Check the inbox and spam folder for <strong className="text-foreground [overflow-wrap:anywhere]">{email.trim()}</strong>. If no link arrives, check the spelling or try a different address.
            </p>
            <Link href="/register" className="mt-4 inline-block font-semibold text-primary hover:underline">Create an account</Link>
            {isMockAuth && (
              <Alert variant="info" className="mt-6 text-left" title="Development mode: no email is sent.">
                <Link href={`/reset-password?token=${encodeURIComponent(email.trim().toLowerCase())}`} className="font-semibold text-primary hover:underline">
                  Open the reset link
                </Link>
              </Alert>
            )}
            <Button variant="outline" size="lg" fullWidth className="mt-8" onClick={() => setRequested(false)}>
              Use a different email
            </Button>
          </div>
        ) : (
          <>
            <AuthHeading icon={<KeyRound />} kicker="Account recovery" title="Forgot your" highlight="password?" description="Enter the email address you used to register." />
            <form noValidate onSubmit={onSubmit} className="grid gap-5">
              {error && !validateEmail(email) && <Alert variant="destructive" title={error} />}
              <FormField label="Work email" error={validateEmail(email) && error ? error : undefined} required>
                <Input
                  type="email"
                  autoComplete="email"
                  placeholder="you@company.com"
                  startAdornment={<Mail />}
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    setError(null);
                  }}
                  autoFocus
                />
              </FormField>
              <Button type="submit" size="lg" fullWidth loading={submitting}>
                Send reset link
              </Button>
            </form>
          </>
        )}
      </SwitchTransition>
    </>
  );
}

export default function ForgotPasswordPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={1} />}>
      <ForgotPassword />
    </React.Suspense>
  );
}
