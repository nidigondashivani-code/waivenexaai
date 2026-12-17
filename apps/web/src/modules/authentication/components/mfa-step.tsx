import * as React from "react";
import { Alert, Button, FormField, Input, OtpInput } from "@wavenexa/ui-components";
import { ArrowLeft, KeyRound } from "lucide-react";
import { AuthHeading } from "@/modules/authentication/components/auth-shell";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { signInErrorMessage } from "@/services/api/errors";
import type { AuthResponse } from "@/services/api/types";

/** Two-step verification: a code from the authenticator app, or a single-use recovery code. */
export function MfaStep({
  token,
  onCancel,
  onSuccess,
}: {
  token: string;
  onCancel: (message?: string) => void;
  onSuccess: (auth: AuthResponse) => Promise<void>;
}) {
  const [useRecovery, setUseRecovery] = React.useState(false);
  const [code, setCode] = React.useState("");
  const [recovery, setRecovery] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const inFlight = React.useRef(false);

  async function verify(value?: string) {
    if (inFlight.current) return;
    const totp = value ?? code;
    if (!useRecovery && !/^\d{6}$/.test(totp)) return setError("Enter the 6-digit code from your authenticator app.");
    if (useRecovery && !/^[a-z2-7]{5}-?[a-z2-7]{5}$/i.test(recovery.trim())) return setError("Recovery codes look like abcde-fghij.");
    inFlight.current = true;
    setSubmitting(true);
    setError(null);
    try {
      const auth = await authApi.loginMfa(
        useRecovery ? { mfaToken: token, recoveryCode: recovery.trim().toLowerCase() } : { mfaToken: token, code: totp },
      );
      await onSuccess(auth);
    } catch (err) {
      const apiErr = err instanceof ApiError ? err : null;
      if (apiErr?.code === "MFA_TOKEN_INVALID") return onCancel(apiErr.message);
      setError(signInErrorMessage(err));
      setCode("");
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return (
    <>
      <AuthHeading
        title="Two-step verification"
        description={
          useRecovery ? "Enter one of the recovery codes you saved when you turned on 2FA." : "Enter the 6-digit code from your authenticator app."
        }
      />
      <form
        noValidate
        className="grid gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
      >
        {error && <Alert variant="destructive" title={error} />}
        {useRecovery ? (
          <FormField label="Recovery code" required>
            <Input
              autoComplete="one-time-code"
              placeholder="abcde-fghij"
              startAdornment={<KeyRound />}
              value={recovery}
              onChange={(e) => setRecovery(e.target.value)}
              className="font-mono"
              autoFocus
            />
          </FormField>
        ) : (
          <div className="grid justify-items-center">
            <OtpInput
              aria-label="6-digit authentication code"
              value={code}
              onChange={setCode}
              onComplete={(v) => void verify(v)}
              invalid={!!error}
              disabled={submitting}
              autoFocus
            />
          </div>
        )}
        <Button type="submit" size="lg" fullWidth loading={submitting}>
          Verify and sign in
        </Button>
        <div className="flex items-center justify-between gap-2 text-sm">
          <button
            type="button"
            className="inline-flex items-center gap-1 font-semibold text-muted-foreground hover:text-foreground"
            onClick={() => onCancel()}
          >
            <ArrowLeft className="size-4" aria-hidden />
            Back
          </button>
          <button
            type="button"
            className="font-semibold text-primary hover:underline"
            onClick={() => {
              setUseRecovery((r) => !r);
              setError(null);
            }}
          >
            {useRecovery ? "Use my authenticator app" : "Use a recovery code"}
          </button>
        </div>
      </form>
    </>
  );
}
