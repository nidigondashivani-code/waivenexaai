"use client";

import * as React from "react";
import { FormField, PasswordInput, PasswordStrength, type PasswordScore } from "@wavenexa/ui-components";
import { authApi } from "@/lib/api/auth";
import { PASSWORD_REQUIREMENTS, estimateScore, passwordChecks } from "@/lib/validation";

/**
 * New-password field with a live strength meter.
 * Requirements are checked instantly on the client; the score comes from the API
 * (POST /auth/password-strength, debounced), which also catches common passwords.
 */
export function NewPasswordField({
  value,
  onChange,
  email,
  name,
  error,
  label = "Password",
  autoFocus,
}: {
  value: string;
  onChange: (value: string) => void;
  email?: string;
  name?: string;
  error?: string;
  label?: string;
  autoFocus?: boolean;
}) {
  const [server, setServer] = React.useState<{ score: PasswordScore; warning: string | null } | null>(null);

  React.useEffect(() => {
    setServer(null);
    if (!value) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      authApi
        .passwordStrength({ password: value, email: email || undefined, name: name || undefined }, controller.signal)
        .then((r) => setServer({ score: r.score, warning: r.feedback.warning }))
        .catch(() => {});
    }, 300);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value, email, name]);

  const checks = passwordChecks(value, email);
  const score = server?.score ?? estimateScore(value, email);

  return (
    <div className="grid gap-3">
      <FormField label={label} error={error} description={server?.warning || undefined} required>
        <PasswordInput
          autoComplete="new-password"
          placeholder="Create a strong password"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => onChange(e.target.value)}
        />
      </FormField>
      <PasswordStrength
        hidden={!value}
        score={score}
        requirements={PASSWORD_REQUIREMENTS.map((r) => ({ label: r.label, met: checks[r.key] }))}
      />
    </div>
  );
}
