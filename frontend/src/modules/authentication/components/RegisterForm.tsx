import { AuthField } from "./AuthField";
import type * as React from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Input, PasswordInput } from "@wavenexa/ui";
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

function RegisterFields({ form, autoFocus }: { form: RegisterFormState; autoFocus: boolean }) {
  const { values, errors, submitting, submit, setValue, touch } = form;
  const bind = (key: keyof RegisterValues) => ({
    name: key,
    disabled: submitting,
    onBlur: () => touch(key),
    value: values[key],
    "data-register-field": key,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => setValue(key, e.target.value),
  });

  return (
    <div>
      <AuthCardHeader title="Create your account" description={`Get started with ${BRAND_NAME} in a few steps.`} />
      <form
        noValidate
        autoComplete="off"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="grid gap-1"
      >
        <AuthField label="Full Name" error={errors.name} required>
          <Input
            autoComplete="off"
            readOnly
            onFocus={(e) => { e.currentTarget.readOnly = false; }}
            placeholder="Alex Morgan"
            maxLength={100}
            startAdornment={<User />}
            autoFocus={autoFocus}
            {...bind("name")}
          />
        </AuthField>
        <AuthField label="Email Address" error={errors.email} required>
          <Input
            type="email"
            autoComplete="off"
            readOnly
            onFocus={(e) => { e.currentTarget.readOnly = false; }}
            inputMode="email"
            placeholder="alex@company.com"
            maxLength={254}
            startAdornment={<Mail />}
            {...bind("email")}
          />
        </AuthField>
        <AuthField label="Password" error={errors.password} required>
          <PasswordInput
            autoComplete="new-password"
            readOnly
            onFocus={(e) => { e.currentTarget.readOnly = false; }}
            placeholder="Create a password"
            maxLength={128}
            startAdornment={<Lock />}
            {...bind("password")}
          />
        </AuthField>
        <AuthField label="Confirm Password" error={errors.confirmPassword} required>
          <PasswordInput
            autoComplete="new-password"
            readOnly
            onFocus={(e) => { e.currentTarget.readOnly = false; }}
            placeholder="Re-enter your password"
            maxLength={128}
            startAdornment={<Lock />}
            {...bind("confirmPassword")}
          />
        </AuthField>
        <p className="mb-2 text-xs leading-5 text-ink-600">
          By selecting Create Account, you agree to the Terms and Conditions and Privacy Policy.
        </p>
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
  const form = useRegisterForm();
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
