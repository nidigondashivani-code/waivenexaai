import { branding } from "@/config/branding";
import * as React from "react";
import { useRouter, useSearchParams, Link } from "@/shared/controllers/router";
import { Alert, Button, OtpInput, toast } from "@wavenexa/ui";
import { ChevronLeft, MailCheck } from "lucide-react";
import { AuthHeading } from "@/features/authentication/views/components/auth-shell";
import { authApi } from "@/services/api/auth";
import { ApiError } from "@/services/api/client";
import { useAuth } from "@/controllers/providers/auth-provider";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

function useCountdown(initial: number) {
  const [seconds, setSeconds] = React.useState(initial);
  React.useEffect(() => {
    if (seconds <= 0) return;
    const t = setTimeout(() => setSeconds((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [seconds]);
  return [seconds, setSeconds] as const;
}

function VerifyEmail() {
  const router = useRouter();
  const params = useSearchParams();
  const email = params.get("email") ?? "";
  const { establish, routeAfterAuth, provider } = useAuth();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [locked, setLocked] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [cooldown, setCooldown] = useCountdown(60);

  async function verify(value = code) {
    if (value.length !== 6 || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const auth = await authApi.verifyEmail({ email, code: value });
      const me = await establish(auth);
      toast.success("Email verified", { description: `Welcome to ${branding.name}.` });
      router.replace(routeAfterAuth(me));
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      setCode("");
      switch (e?.code) {
        case "OTP_INVALID": {
          const left = e.details?.remainingAttempts;
          setError(`That code isn't right.${typeof left === "number" ? ` ${left} attempt${left === 1 ? "" : "s"} left.` : ""}`);
          break;
        }
        case "OTP_EXPIRED":
          setError("This code has expired. Request a new one below.");
          break;
        case "OTP_ATTEMPTS_EXCEEDED":
          setLocked(true);
          setError("Too many incorrect attempts. Request a new code to continue.");
          break;
        case "OTP_NOT_FOUND":
          setError("No active code for this email. Request a new one below.");
          break;
        default:
          setError(e?.message ?? "Verification failed. Please try again.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function resend() {
    setResending(true);
    try {
      const r = await authApi.resendOtp({ email });
      setCooldown(r.resendAvailableInSeconds);
      setLocked(false);
      setError(null);
      setCode("");
      toast.success("New code sent", { description: `Check ${email}` });
    } catch (err) {
      const e = err instanceof ApiError ? err : null;
      const retry = e?.details?.retryAfterSeconds;
      if (e?.code === "OTP_RESEND_COOLDOWN" && typeof retry === "number") setCooldown(retry);
      else toast.error(e?.message ?? "Couldn't resend the code.");
    } finally {
      setResending(false);
    }
  }

  if (!email) {
    return (
      <Alert variant="warning" title="Missing email address">
        Start from <Link href="/register" className="underline">registration</Link> or <Link href="/login" className="underline">sign in</Link>.
      </Alert>
    );
  }

  return (
    <>
      <Button asChild variant="link" size="sm" className="-mt-2 mb-6 text-muted-foreground">
        <Link href="/register">
          <ChevronLeft /> Back
        </Link>
      </Button>
      <AuthHeading
        icon={<MailCheck />}
        kicker="Almost there"
        title="Check your"
        highlight="inbox."
        description={
          <>
            We sent a 6-digit code to <strong className="font-semibold text-foreground">{email}</strong>. It expires in 10 minutes.
          </>
        }
      />
      <form
        className="grid gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          void verify();
        }}
      >
        {provider === "mock" && <Alert variant="info" title="Development mode: no email is sent. Use the code 123456." />}
        <OtpInput value={code} onChange={setCode} onComplete={(v) => void verify(v)} invalid={!!error} disabled={locked || submitting} autoFocus />
        {error && <p role="alert" className="-mt-2 text-sm font-medium text-destructive">{error}</p>}
        <Button type="submit" size="lg" fullWidth loading={submitting} disabled={code.length !== 6 || locked}>
          Verify email
        </Button>
      </form>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Didn&apos;t receive it?{" "}
        {cooldown > 0 ? (
          <span className="font-mono text-xs">
            Resend in {Math.floor(cooldown / 60)}:{String(cooldown % 60).padStart(2, "0")}
          </span>
        ) : (
          <Button variant="link" size="sm" onClick={resend} loading={resending}>
            Resend code
          </Button>
        )}
      </p>
    </>
  );
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={1} />}>
      <VerifyEmail />
    </React.Suspense>
  );
}
