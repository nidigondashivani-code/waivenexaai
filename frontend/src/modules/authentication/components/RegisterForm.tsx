import type * as React from "react";
import { Alert, Checkbox, FormField, Input, Label, PasswordInput } from "@wavenexa/ui";
import { ArrowRight, Building2, Mail, User } from "lucide-react";
import { NewPasswordField } from "@/features/authentication/views/components/password-field";
import { Link } from "@/shared/controllers/router";
import { BRAND_NAME } from "../constants";
import { useAutoFocus } from "../hooks/use-auto-focus";
import { useRegisterForm } from "../hooks/use-register-form";
import type { RegisterValues } from "../types";
import { AuthCardHeader } from "./AuthCard";
import { SocialLoginButtons } from "./SocialLoginButtons";
import { SubmitButton } from "./SubmitButton";

const EMAIL_TAKEN = (
  <span>
    An account with this email already exists.{" "}
    <Link href="/login" className="underline">
      Sign In
    </Link>
  </span>
);

/** Account sign-up. Email verification and the organization setup wizard follow it. */
export function RegisterForm() {
  const autoFocus = useAutoFocus();
  const { values, terms, errors, submitting, submit, setValue, acceptTerms } = useRegisterForm(EMAIL_TAKEN);
  const bind = (key: keyof RegisterValues) => ({
    name: key,
    value: values[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValue(key, e.target.value),
  });

  return (
    <div className="animate-in fade-in-0 duration-300">
      <AuthCardHeader title="Create your workspace" description={`Get started with ${BRAND_NAME}`} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-3.5"
      >
        {errors.form && <Alert variant="destructive" title={errors.form} />}
        <FormField label="Organization Name" error={errors.organization} required>
          <Input autoComplete="organization" placeholder="Acme Inc." startAdornment={<Building2 />} autoFocus={autoFocus} {...bind("organization")} />
        </FormField>
        <FormField label="Full Name" error={errors.name} required>
          <Input autoComplete="name" placeholder="Alex Morgan" startAdornment={<User />} {...bind("name")} />
        </FormField>
        <FormField label="Work Email" error={errors.email} required>
          <Input type="email" autoComplete="email" placeholder="alex@company.com" startAdornment={<Mail />} {...bind("email")} />
        </FormField>
        <NewPasswordField
          value={values.password}
          onChange={(password) => setValue("password", password)}
          email={values.email}
          name={values.name}
          error={errors.password}
        />
        <FormField label="Confirm Password" error={errors.confirmPassword} required>
          <PasswordInput autoComplete="new-password" placeholder="Re-enter your password" {...bind("confirmPassword")} />
        </FormField>
        <div className="grid gap-1.5">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="terms"
              checked={terms}
              aria-invalid={!!errors.terms || undefined}
              aria-describedby={errors.terms ? "terms-error" : undefined}
              onCheckedChange={(v) => acceptTerms(v === true)}
              className="mt-0.5"
            />
            <Label htmlFor="terms" className="font-normal leading-snug text-ink-600">
              I agree to the Terms of Service and Privacy Policy.
            </Label>
          </div>
          {errors.terms && (
            <p id="terms-error" role="alert" className="text-xs font-medium text-destructive">
              {errors.terms}
            </p>
          )}
        </div>
        <SubmitButton loading={submitting} rightIcon={<ArrowRight />}>
          Create Workspace
        </SubmitButton>
      </form>
      <SocialLoginButtons label="or sign up with" compact />
      <p className="mt-5 text-center text-sm text-ink-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign In
        </Link>
      </p>
    </div>
  );
}
