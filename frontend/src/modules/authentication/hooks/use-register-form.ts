import * as React from "react";
import { ApiError } from "@/services/api/client";
import { useRouter } from "@/shared/controllers/router";
import { validateEmail, validateName, validatePassword } from "@/shared/services/utils/validation";
import { registerWorkspace } from "../services/register-workspace";
import type { RegisterErrors, RegisterValues } from "../types";

const EMPTY: RegisterValues = { organization: "", name: "", email: "", password: "", confirmPassword: "" };

/** Same limits as the API's CreateOrganizationDto. */
function validateOrganization(name: string): string | undefined {
  const { length } = name.trim();
  if (length < 2) return "Enter your organization's name.";
  if (length > 100) return "Name must be 100 characters or fewer.";
}

function validateConfirmation({ password, confirmPassword }: RegisterValues): string | undefined {
  if (!confirmPassword) return "Confirm your password.";
  if (confirmPassword !== password) return "Passwords don't match.";
}

/** Sign-up state and flow. `emailTaken` is the message for an address that already has an account. */
export function useRegisterForm(emailTaken: React.ReactNode) {
  const router = useRouter();
  const [values, setValues] = React.useState(EMPTY);
  const [terms, setTerms] = React.useState(false);
  const [errors, setErrors] = React.useState<RegisterErrors>({});
  const [submitting, setSubmitting] = React.useState(false);

  async function submit() {
    const invalid: RegisterErrors = {
      organization: validateOrganization(values.organization),
      name: validateName(values.name) ?? undefined,
      email: validateEmail(values.email) ?? undefined,
      password: validatePassword(values.password, values.email) ?? undefined,
      confirmPassword: validateConfirmation(values),
      terms: terms ? undefined : "Please accept the terms to continue.",
    };
    if (Object.values(invalid).some(Boolean)) return setErrors(invalid);

    setSubmitting(true);
    try {
      const email = await registerWorkspace(values);
      router.push(`/verify-email?email=${encodeURIComponent(email)}`);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "EMAIL_TAKEN") setErrors({ email: emailTaken });
      else if (apiErr?.code === "WEAK_PASSWORD" || apiErr?.code === "VALIDATION_FAILED") setErrors({ form: apiErr.messages.join(" ") });
      else setErrors({ form: apiErr?.message ?? "Something went wrong. Please try again." });
    } finally {
      setSubmitting(false);
    }
  }

  return {
    values,
    terms,
    errors,
    submitting,
    submit,
    setValue(key: keyof RegisterValues, value: string) {
      setValues((v) => ({ ...v, [key]: value }));
      setErrors((e) => ({ ...e, [key]: undefined, form: undefined }));
    },
    acceptTerms(accepted: boolean) {
      setTerms(accepted);
      setErrors((e) => ({ ...e, terms: undefined }));
    },
  };
}
