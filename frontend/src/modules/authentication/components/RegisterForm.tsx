import type * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Checkbox, FormField, Input, Label, PasswordInput } from "@wavenexa/ui";
import { ArrowRight, Lock, Mail, User } from "lucide-react";
import { Link } from "@/shared/controllers/router";
import { BRAND_NAME } from "../constants";
import { useOtpVerification, type OtpTimers } from "../hooks/use-otp-verification";
import { useRegisterForm, type RegisterFormState } from "../hooks/use-register-form";
import type { RegisterValues } from "../types";
import { AuthCardHeader } from "./AuthCard";
import { OtpVerificationCard } from "./OtpVerificationCard";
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

/**
 * Every field keeps a one-line row for its error message (empty until needed), so messages appearing or
 * clearing never change the card's height: nothing around the form moves. A longer message may wrap.
 */
// 1.125rem = the line height of FormField's error text (text-xs with its icon), measured: 18px.
const FIELD_CLASS = "gap-1.5 grid-rows-[auto_auto_minmax(1.125rem,auto)]";

/** Sign-up form fields. State and submission live in useRegisterForm. */
function RegisterFields({ form, autoFocus }: { form: RegisterFormState; autoFocus: boolean }) {
  const { values, terms, errors, submitting, submit, setValue, acceptTerms } = form;
  const bind = (key: keyof RegisterValues) => ({
    name: key,
    value: values[key],
    "data-register-field": key,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValue(key, e.target.value),
  });

  return (
    <div>
      <AuthCardHeader title="Create your account" description={`Get started with ${BRAND_NAME} in a few steps.`} />
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-1"
      >
        <FormField className={FIELD_CLASS} label="Full Name" error={errors.name} required>
          <Input autoComplete="name" placeholder="Alex Morgan" maxLength={100} startAdornment={<User />} autoFocus={autoFocus} {...bind("name")} />
        </FormField>
        <FormField className={FIELD_CLASS} label="Email Address" error={errors.email} required>
          <Input type="email" autoComplete="email" inputMode="email" placeholder="alex@company.com" maxLength={254} startAdornment={<Mail />} {...bind("email")} />
        </FormField>
        <FormField className={FIELD_CLASS} label="Password" error={errors.password} required>
          <PasswordInput autoComplete="new-password" placeholder="Create a password" maxLength={128} startAdornment={<Lock />} {...bind("password")} />
        </FormField>
        <FormField className={FIELD_CLASS} label="Confirm Password" error={errors.confirmPassword} required>
          <PasswordInput autoComplete="new-password" placeholder="Re-enter your password" maxLength={128} startAdornment={<Lock />} {...bind("confirmPassword")} />
        </FormField>
        <div className="grid gap-1.5 pb-1">
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="terms"
              data-register-field="terms"
              checked={terms}
              aria-invalid={!!errors.terms || undefined}
              aria-describedby={errors.terms ? "terms-error" : undefined}
              onCheckedChange={(v) => acceptTerms(v === true)}
              className="mt-0.5"
            />
            <Label htmlFor="terms" className="font-normal leading-snug text-ink-600">
              I agree to the Terms and Conditions and Privacy Policy.
            </Label>
          </div>
          {/* Reserved line: the terms error, or a problem the API reported for the whole form (the API is
              only called once the terms are accepted, so the two never compete). */}
          <p id="terms-error" role="alert" className="min-h-4 text-xs leading-4 font-medium text-destructive">
            {errors.terms ?? errors.form}
          </p>
        </div>
        <SubmitButton loading={submitting} rightIcon={<ArrowRight />}>
          Create Account
        </SubmitButton>
      </form>
      <SocialLoginButtons label="or sign up with" />
      <p className="mt-4 text-center text-sm text-ink-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Sign In
        </Link>
      </p>
    </div>
  );
}

function OtpStep({ email, timers, onChangeEmail, onBack }: { email: string; timers: OtpTimers; onChangeEmail: () => void; onBack: () => void }) {
  const otp = useOtpVerification(email, timers);
  return <OtpVerificationCard otp={otp} onChangeEmail={onChangeEmail} onBack={onBack} />;
}

/**
 * Back face of the authentication card: sign-up, then email verification in the same card (fade and
 * slide between the two). The form keeps what was typed while the code is being entered.
 */
export function RegisterPanel({ autoFocus }: { autoFocus: boolean }) {
  const form = useRegisterForm(EMAIL_TAKEN);
  const reduce = useReducedMotion();
  const { step } = form;
  const offset = reduce ? 0 : 24;

  return (
    <AnimatePresence mode="wait" initial={false}>
      {step.kind === "form" ? (
        <motion.div
          key="form"
          initial={{ opacity: 0, x: -offset }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: -offset }}
          transition={{ duration: reduce ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <RegisterFields form={form} autoFocus={autoFocus} />
        </motion.div>
      ) : (
        <motion.div
          key={`otp-${step.attempt}`}
          initial={{ opacity: 0, x: offset }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: offset }}
          transition={{ duration: reduce ? 0.12 : 0.28, ease: [0.22, 1, 0.36, 1] }}
        >
          <OtpStep email={step.email} timers={step.timers} onChangeEmail={() => form.backToForm("email")} onBack={() => form.backToForm("name")} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}
