import * as React from "react";
import { useRouter, useSearchParams, Link } from "@/shared/controllers/router";
import { Alert, Button, FormField, PasswordInput, toast } from "@wavenexa/ui";
import { ShieldCheck } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { NewPasswordField } from "@/features/authentication/views/components/password-field";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { validatePassword } from "@/shared/services/utils/validation";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

function ResetPassword() {
  const router = useRouter();
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = React.useState("");
  const [confirm, setConfirm] = React.useState("");
  const [errors, setErrors] = React.useState<{ password?: string; confirm?: string; form?: React.ReactNode }>({});
  const [submitting, setSubmitting] = React.useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next = {
      password: validatePassword(password) ?? undefined,
      confirm: confirm !== password ? "Passwords don't match." : undefined,
    };
    if (next.password || next.confirm) return setErrors(next);
    setSubmitting(true);
    setErrors({});
    try {
      await authApi.resetPassword({ token, password });
      toast.success("Password updated", { description: "You've been signed out of all devices." });
      router.replace("/login?reset=1");
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      if (e?.code === "RESET_TOKEN_INVALID" || e?.code === "RESET_TOKEN_EXPIRED") {
        setErrors({
          form: (
            <>
              This reset link is {e.code === "RESET_TOKEN_EXPIRED" ? "expired" : "invalid or already used"}.{" "}
              <Link href="/forgot-password" className="underline">
                Request a new one
              </Link>
              .
            </>
          ),
        });
      } else {
        setErrors({ form: e?.messages.join(" ") ?? "Something went wrong. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (!token) {
    return (
      <Alert variant="warning" title="Reset link is incomplete">
        Open the link from your email again, or <Link href="/forgot-password" className="underline">request a new one</Link>.
      </Alert>
    );
  }

  return (
    <>
      <AuthHeading icon={<ShieldCheck />} kicker="Account recovery" title="Set a new" highlight="password." description="Choose a strong password you don't use anywhere else. This signs you out everywhere." />
      <form noValidate onSubmit={onSubmit} className="grid gap-5">
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <NewPasswordField label="New password" value={password} onChange={setPassword} error={errors.password} autoFocus />
        <FormField label="Confirm password" error={errors.confirm} required>
          <PasswordInput autoComplete="new-password" placeholder="Repeat your password" value={confirm} onChange={(e) => setConfirm(e.target.value)} />
        </FormField>
        <Button type="submit" size="lg" fullWidth loading={submitting}>
          Update password
        </Button>
      </form>
    </>
  );
}

export default function ResetPasswordPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={2} />}>
      <ResetPassword />
    </React.Suspense>
  );
}
