import * as React from "react";
import { toast } from "@wavenexa/ui";
import { ApiError } from "@/services/api/client";
import { TOASTS } from "../constants";
import { registerWorkspace } from "../services/register-workspace";
import type { RegisterErrors, RegisterField, RegisterValues } from "../types";
import {
  validateSignupConfirmation,
  validateSignupEmail,
  validateSignupName,
  validateSignupPassword,
  validateSignupTerms,
} from "../utils/password-rules";
import type { OtpTimers } from "./use-otp-verification";

const EMPTY: RegisterValues = { name: "", email: "", password: "", confirmPassword: "" };
const FIELD_ORDER: readonly RegisterField[] = ["name", "email", "password", "confirmPassword", "terms"];

/** Every field's error at once (undefined where valid). */
function validate(values: RegisterValues, terms: boolean): Record<RegisterField, string | undefined> {
  return {
    name: validateSignupName(values.name),
    email: validateSignupEmail(values.email),
    password: validateSignupPassword(values.password),
    confirmPassword: validateSignupConfirmation(values.password, values.confirmPassword),
    terms: validateSignupTerms(terms),
  };
}

/** Maps the API's validation messages (same wording as the form) back onto their fields. */
function fieldErrorsFromApi(messages: string[]): RegisterErrors {
  const errors: RegisterErrors = {};
  for (const message of messages) {
    const field: RegisterField | null = /^Full name/.test(message) ? "name"
      : /^(Email address|Enter a valid email)/.test(message) ? "email"
      : /^Confirm password|^Passwords do not match/.test(message) ? "confirmPassword"
      : /^Password|password is too common/i.test(message) ? "password"
      : /Terms and Conditions/.test(message) ? "terms"
      : null;
    if (field) errors[field] ??= message;
    else errors.form ??= message;
  }
  return errors;
}

export type RegisterStep = { kind: "form" } | { kind: "otp"; email: string; timers: OtpTimers; attempt: number };

/**
 * Create Account state and flow. Nothing is shown while the person first fills the form in; pressing
 * Create Account validates every field at once, and from then on each field is re-checked as it changes.
 * Only a fully valid form reaches the API, which creates the pending registration and emails the code.
 */
export function useRegisterForm(emailTaken: React.ReactNode) {
  const [values, setValues] = React.useState(EMPTY);
  const [terms, setTerms] = React.useState(false);
  // Client-side errors (re-checked as the person types after the first attempt) and errors only the API
  // can know (email taken, common password), which stay until their own field changes.
  const [clientErrors, setClientErrors] = React.useState<RegisterErrors>({});
  const [serverErrors, setServerErrors] = React.useState<RegisterErrors>({});
  const [attempted, setAttempted] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [step, setStep] = React.useState<RegisterStep>({ kind: "form" });
  const inFlight = React.useRef(false);
  const attempts = React.useRef(0);

  const errors: RegisterErrors = { ...serverErrors };
  for (const [key, message] of Object.entries(clientErrors)) if (message) (errors as Record<string, React.ReactNode>)[key] = message;

  function changed(field: RegisterField, nextValues: RegisterValues, nextTerms: boolean) {
    setServerErrors((e) => ({ ...e, [field]: undefined, form: undefined }));
    // Before the first attempt nothing is shown; afterwards every field is kept in step with the input.
    if (attempted) setClientErrors(validate(nextValues, nextTerms));
  }

  async function submit() {
    if (inFlight.current) return;
    setAttempted(true);
    const invalid = validate(values, terms);
    setClientErrors(invalid);
    if (Object.values(invalid).some(Boolean)) {
      // Take keyboard and screen-reader users to the first problem.
      const first = FIELD_ORDER.find((k) => invalid[k]);
      document.querySelector<HTMLElement>(`[data-register-field="${first}"]`)?.focus();
      return;
    }

    inFlight.current = true;
    setSubmitting(true);
    setServerErrors({});
    const id = toast.loading(TOASTS.sending);
    try {
      const { email, otp } = await registerWorkspace(values);
      toast.success(TOASTS.codeSent, { id });
      attempts.current += 1;
      setStep({ kind: "otp", email, timers: otp, attempt: attempts.current });
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "EMAIL_TAKEN") {
        setServerErrors({ email: emailTaken });
        toast.error(TOASTS.registrationFailed, { id, description: "An account with this email already exists." });
      } else if (apiErr?.code === "MAIL_UNAVAILABLE") {
        setServerErrors({ form: "We couldn't send the verification email. Please try again." });
        toast.error(TOASTS.sendFailed, { id, description: "Please try again." });
      } else if (apiErr?.status === 429) {
        const message = apiErr.code === "OTP_RESEND_COOLDOWN" ? apiErr.message : "Too many attempts. Please wait a few minutes and try again.";
        setServerErrors({ form: message });
        toast.error(TOASTS.registrationFailed, { id, description: message });
      } else if (apiErr?.status === 400) {
        const mapped = fieldErrorsFromApi(apiErr.messages);
        setServerErrors(mapped);
        toast.error(TOASTS.registrationFailed, { id, description: "Please correct the highlighted fields." });
      } else {
        const message = apiErr?.message ?? "Something went wrong. Please try again.";
        setServerErrors({ form: message });
        toast.error(TOASTS.registrationFailed, { id, description: message });
      }
    }
    inFlight.current = false;
    setSubmitting(false);
  }

  return {
    values,
    terms,
    errors,
    submitting,
    step,
    submit,
    setValue(key: keyof RegisterValues, value: string) {
      const next = { ...values, [key]: value };
      setValues(next);
      changed(key, next, terms);
    },
    acceptTerms(accepted: boolean) {
      setTerms(accepted);
      changed("terms", values, accepted);
    },
    /** Back to the filled-in form (the pending registration is replaced when it is submitted again). */
    backToForm(focus?: keyof RegisterValues) {
      setStep({ kind: "form" });
      if (focus) {
        requestAnimationFrame(() => {
          const el = document.querySelector<HTMLInputElement>(`[data-register-field="${focus}"]`);
          el?.focus();
          el?.select();
        });
      }
    },
  };
}

export type RegisterFormState = ReturnType<typeof useRegisterForm>;
