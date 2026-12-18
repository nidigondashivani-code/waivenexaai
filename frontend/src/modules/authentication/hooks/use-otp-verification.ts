import * as React from "react";
import { toast } from "@wavenexa/ui";
import { useAuth } from "@/controllers/providers/auth-provider";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { useRouter } from "@/shared/controllers/router";
import { OTP_LENGTH, TOASTS } from "../constants";

/** Seconds left until `deadline` (a Date.now() timestamp), ticking once a second. */
function useDeadline(initialSeconds: number) {
  const [deadline, setDeadline] = React.useState(() => Date.now() + initialSeconds * 1000);
  const left = () => Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  const [seconds, setSeconds] = React.useState(left);
  React.useEffect(() => {
    setSeconds(left());
    const timer = setInterval(() => {
      const next = left();
      setSeconds(next);
      if (next === 0) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `left` only reads `deadline`.
  }, [deadline]);
  const restart = React.useCallback((s: number) => setDeadline(Date.now() + s * 1000), []);
  return [seconds, restart] as const;
}

export interface OtpTimers {
  expiresInSeconds: number;
  resendAvailableInSeconds: number;
}

/**
 * Entering the emailed 4-digit code: verification, resend with cooldown, expiry countdown and the errors
 * the API returns. On success the API has started a session; the person is routed like any sign-in
 * (new sign-ups land in the onboarding wizard, which creates their organization).
 */
export function useOtpVerification(email: string, timers: OtpTimers = { expiresInSeconds: 300, resendAvailableInSeconds: 60 }) {
  const router = useRouter();
  const { establish, routeAfterAuth } = useAuth();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [locked, setLocked] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [expiresIn, restartExpiry] = useDeadline(timers.expiresInSeconds);
  const [cooldown, restartCooldown] = useDeadline(timers.resendAvailableInSeconds);
  const inFlight = React.useRef(false);
  const expired = expiresIn === 0;

  async function verify(value = code) {
    if (inFlight.current) return;
    if (value.length !== OTP_LENGTH) return setError(`Enter the ${OTP_LENGTH}-digit code from your email.`);
    if (expired) return setError("This code has expired. Request a new code.");
    inFlight.current = true;
    setVerifying(true);
    setError(null);
    const id = toast.loading(TOASTS.verifying);
    try {
      const auth = await authApi.verifyEmail({ email, code: value });
      const me = await establish(auth);
      toast.success(TOASTS.verified, { id });
      router.replace(routeAfterAuth(me));
      return; // Stay busy until the next page takes over.
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      setCode("");
      if (e?.code === "OTP_INVALID") {
        const left = e.details?.remainingAttempts;
        setError(`Invalid code.${typeof left === "number" ? ` ${left} attempt${left === 1 ? "" : "s"} left.` : " Check the code and try again."}`);
        toast.error(TOASTS.invalidOtp, { id });
      } else if (e?.code === "OTP_EXPIRED" || e?.code === "OTP_NOT_FOUND") {
        setError("This code has expired. Request a new code.");
        toast.error(TOASTS.expiredOtp, { id });
      } else if (e?.status === 429) {
        setLocked(true);
        setError("Too many verification attempts. Request a new code to continue.");
        toast.error(TOASTS.tooManyAttempts, { id });
      } else if (e?.code === "EMAIL_ALREADY_VERIFIED") {
        setError("This email is already verified. Sign in to continue.");
        toast.dismiss(id);
      } else {
        setError(e?.message ?? "Verification failed. Please try again.");
        toast.error(TOASTS.verifyFailed, { id });
      }
    }
    inFlight.current = false;
    setVerifying(false);
  }

  async function resend() {
    if (resending) return;
    if (cooldown > 0) {
      toast.info(TOASTS.resendCountdown(cooldown), { id: "otp-resend-cooldown" });
      return;
    }
    setResending(true);
    const id = toast.loading(TOASTS.sending);
    try {
      const r = await authApi.resendOtp({ email });
      restartCooldown(r.resendAvailableInSeconds);
      restartExpiry(r.expiresInSeconds);
      setLocked(false);
      setError(null);
      setCode("");
      toast.success(TOASTS.codeSent, { id });
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      const retry = e?.details?.retryAfterSeconds;
      if (e?.code === "OTP_RESEND_COOLDOWN" && typeof retry === "number") {
        restartCooldown(retry);
        toast.info(TOASTS.resendCountdown(retry), { id });
      } else if (e?.status === 429) {
        toast.error(TOASTS.tooManyAttempts, { id });
      } else {
        toast.error(TOASTS.sendFailed, { id, description: "Please try again in a moment." });
      }
    } finally {
      setResending(false);
    }
  }

  return {
    email,
    code,
    setCode(value: string) {
      setCode(value);
      if (error && !locked) setError(null);
    },
    error,
    locked,
    expired,
    expiresIn,
    cooldown,
    verifying,
    resending,
    verify,
    resend,
  };
}

export type OtpVerificationState = ReturnType<typeof useOtpVerification>;
