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
} from "../utils/password-rules";
import type { OtpTimers } from "./use-otp-verification";

const EMPTY: RegisterValues = { name: "", email: "", password: "", confirmPassword: "" };
const FIELD_ORDER: readonly RegisterField[] = ["name", "email", "password", "confirmPassword"];

/** Every field's error at once (undefined where valid). */
function validate(values: RegisterValues): Record<RegisterField, string | undefined> {
  return {
    name: validateSignupName(values.name),
    email: validateSignupEmail(values.email),
    password: validateSignupPassword(values.password),
    confirmPassword: validateSignupConfirmation(values.password, values.confirmPassword),
  };
}

function focusFirst(errors: RegisterErrors) {
  const first = FIELD_ORDER.find((key) => errors[key]);
  if (first) document.querySelector<HTMLElement>('[data-register-field="' + first + '"]')?.focus();
}

export type RegisterStep = { kind: "form" } | { kind: "otp"; email: string; timers: OtpTimers; attempt: number };

export function useRegisterForm() {
  const [values, setValues] = React.useState(EMPTY);
  const [touched, setTouched] = React.useState<Partial<Record<RegisterField, boolean>>>({});
  const [serverErrors, setServerErrors] = React.useState<RegisterErrors>({});
  const [submitting, setSubmitting] = React.useState(false);
  const [step, setStep] = React.useState<RegisterStep>({ kind: "form" });
  const inFlight = React.useRef(false);
  const attempts = React.useRef(0);

  const errors: RegisterErrors = { ...serverErrors };
  const invalid = validate(values);
  for (const key of FIELD_ORDER) {
    if (touched[key] && invalid[key]) errors[key] = invalid[key];
  }

  async function submit() {
    if (inFlight.current) return;
    setTouched({ name: true, email: true, password: true, confirmPassword: true });
    const issues = { ...invalid, ...serverErrors };
    if (Object.values(issues).some(Boolean)) return focusFirst(issues);

    inFlight.current = true;
    setSubmitting(true);
    setServerErrors({});
    try {
      const { email, otp } = await registerWorkspace(values);
      toast.success(TOASTS.codeSent);
      attempts.current += 1;
      setStep({ kind: "otp", email, timers: otp, attempt: attempts.current });
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      // Use local copy only. API messages can contain internal details.
      const fields: RegisterErrors = {};
      if (apiErr?.code === "WEAK_PASSWORD") {
        fields.password = "This password is too common. Choose a less predictable one.";
      } else if (apiErr?.code === "EMAIL_TAKEN") {
        fields.email = "Unable to register. Try signing in or use another email.";
      } else if (apiErr?.status === 400) {
        for (const message of apiErr.messages) {
          if (message === "Please enter a valid email address.") fields.email = message;
          if (message === "Passwords do not match.") fields.confirmPassword = message;
          if (message === "Full name must be at least 2 characters.") fields.name = message;
        }
      }
      if (Object.keys(fields).length) {
        setServerErrors(fields);
        requestAnimationFrame(() => focusFirst(fields));
      } else {
        const description = apiErr?.status === 429 ? "Too many attempts. Please wait a few minutes and try again."
          : apiErr?.code === "MAIL_UNAVAILABLE" ? "We couldn't send the verification email. Please try again."
          : apiErr?.status === 0 ? "Check your connection and try again."
          : "Something went wrong. Please try again.";
        toast.error(TOASTS.registrationFailed, { description });
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return {
    values,
    errors,
    submitting,
    step,
    submit,
    setValue(key: keyof RegisterValues, value: string) {
      setValues((prev) => ({ ...prev, [key]: value }));
      if (serverErrors[key] || (key === "password" && serverErrors.confirmPassword)) {
        setServerErrors((prev) => {
          const next = { ...prev };
          delete next[key];
          if (key === "password") delete next.confirmPassword;
          return next;
        });
      }
    },
    touch(key: RegisterField) {
      if (!touched[key]) setTouched((prev) => ({ ...prev, [key]: true }));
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
