import * as React from "react";
import { useRouter, Link, dynamic } from "@/shared/controllers/router";
import { Alert, Button, Checkbox, FormField, Input, Label } from "@wavenexa/ui";
import { ArrowRight, Mail, Rocket, User } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { NewPasswordField } from "@/features/authentication/views/components/password-field";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { validateEmail, validateName, validatePassword } from "@/shared/services/utils/validation";
import { AuthFormSkeleton, PanelSkeleton } from "@/shared/views/components/lazy";

/** Social sign-up sits below the form, so its code loads after the form is interactive. */
const OAuthButtons = dynamic(() => import("@/features/authentication/views/components/oauth-buttons").then((m) => m.OAuthButtons), {
  loading: () => <PanelSkeleton rows={1} className="mt-6" label="Loading sign-up options" />,
});

type Errors = Partial<Record<"name" | "email" | "password" | "terms" | "form", React.ReactNode>>;

function Register() {
  const router = useRouter();
  const [form, setForm] = React.useState({ name: "", email: "", password: "" });
  const [terms, setTerms] = React.useState(false);
  const [errors, setErrors] = React.useState<Errors>({});
  const [submitting, setSubmitting] = React.useState(false);

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    setErrors((er) => ({ ...er, [key]: undefined, form: undefined }));
  };

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const next: Errors = {
      name: validateName(form.name) ?? undefined,
      email: validateEmail(form.email) ?? undefined,
      password: validatePassword(form.password, form.email) ?? undefined,
      terms: terms ? undefined : "Please accept the terms to continue.",
    };
    if (Object.values(next).some(Boolean)) return setErrors(next);

    setSubmitting(true);
    try {
      const email = form.email.trim().toLowerCase();
      await authApi.register({ name: form.name.trim(), email, password: form.password });
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "EMAIL_TAKEN") {
        setErrors({
          email: (
            <>
              An account with this email already exists.{" "}
              <Link href="/login" className="underline">
                Sign in
              </Link>
            </>
          ),
        });
      } else if (apiErr?.code === "WEAK_PASSWORD" || apiErr?.code === "VALIDATION_FAILED") {
        setErrors({ form: apiErr.messages.join(" ") });
      } else {
        setErrors({ form: apiErr?.message ?? "Something went wrong. Please try again." });
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <AuthHeading icon={<Rocket />} kicker="Let's get you set up" title="Create your" highlight="account." description="Start with your details. You'll set up your organization next." />
      <form noValidate onSubmit={onSubmit} className="grid gap-3">
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Full name" error={errors.name} required>
          <Input autoComplete="name" placeholder="Alex Morgan" startAdornment={<User />} value={form.name} onChange={set("name")} autoFocus />
        </FormField>
        <FormField label="Work email" error={errors.email} required>
          <Input type="email" autoComplete="email" placeholder="alex@company.com" startAdornment={<Mail />} value={form.email} onChange={set("email")} />
        </FormField>
        <NewPasswordField
          value={form.password}
          onChange={(password) => {
            setForm((f) => ({ ...f, password }));
            setErrors((er) => ({ ...er, password: undefined }));
          }}
          email={form.email}
          name={form.name}
          error={errors.password as string | undefined}
        />
        <div className="grid gap-1.5">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="terms"
              checked={terms}
              aria-invalid={!!errors.terms || undefined}
              onCheckedChange={(v) => {
                setTerms(v === true);
                setErrors((er) => ({ ...er, terms: undefined }));
              }}
              className="mt-0.5"
            />
            <Label htmlFor="terms" className="font-normal leading-snug text-muted-foreground">
              I agree to the Terms of Service and Privacy Policy.
            </Label>
          </div>
          {errors.terms && <p className="text-xs font-medium text-destructive">{errors.terms}</p>}
        </div>
        <Button type="submit" size="lg" fullWidth loading={submitting} rightIcon={<ArrowRight />}>
          Create account
        </Button>
      </form>
      <OAuthButtons label="or sign up with" />
      <p className="mt-4 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </>
  );
}

export default function RegisterPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={3} label="Loading sign-up" />}>
      <Register />
    </React.Suspense>
  );
}
