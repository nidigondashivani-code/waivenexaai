import * as React from "react";
import { Button, OtpInput, cn } from "@wavenexa/ui";
import { ArrowLeft, MailCheck, PencilLine, RotateCw, Timer } from "lucide-react";
import { OTP_LENGTH } from "../constants";
import type { OtpVerificationState } from "../hooks/use-otp-verification";
import { SubmitButton } from "./SubmitButton";

/** "alex.morgan@company.com" → "a********n@company.com" (enough to recognise, not to read off a screen). */
export function maskEmail(email: string): string {
  const [local = "", domain = ""] = email.split("@");
  if (!domain) return email;
  const shown = local.length <= 2 ? `${local[0] ?? ""}*` : `${local[0]}${"*".repeat(Math.min(8, local.length - 2))}${local.at(-1)}`;
  return `${shown}@${domain}`;
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

/**
 * Email verification step: four single-digit boxes (paste, Backspace and arrow keys supported), expiry
 * countdown, resend with cooldown, and ways back. State comes from useOtpVerification.
 */
export function OtpVerificationCard({
  otp,
  onChangeEmail,
  onBack,
  backLabel = "Back to Registration",
  autoFocus = true,
}: {
  otp: OtpVerificationState;
  onChangeEmail?: () => void;
  onBack?: () => void;
  backLabel?: string;
  autoFocus?: boolean;
}) {
  const groupRef = React.useRef<HTMLDivElement>(null);
  const errorId = React.useId();
  const descriptionId = React.useId();

  // After a wrong code the boxes are cleared: put the cursor back in the first one.
  React.useEffect(() => {
    if (otp.error && !otp.locked) groupRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [otp.error, otp.locked]);

  return (
    <div>
      <div className="mb-5 flex flex-col items-center text-center">
        <span className="auth-gradient mb-3 grid size-12 place-items-center rounded-2xl text-white shadow-md shadow-primary/20">
          <MailCheck className="size-6" aria-hidden />
        </span>
        <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight">Verify Your Email</h1>
        <p id={descriptionId} className="mt-1.5 text-sm text-ink-600">
          Enter the {OTP_LENGTH}-digit verification code from your email.
        </p>
        <p className="mt-2 max-w-full rounded-full bg-primary-soft px-3 py-1 text-center text-sm font-semibold text-primary [overflow-wrap:anywhere]" aria-label={`Verification email for ${maskEmail(otp.email)}`}>
          {maskEmail(otp.email)}
        </p>
      </div>

      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void otp.verify();
        }}
        className="grid gap-4"
      >
        <div ref={groupRef} className="grid min-w-0 grid-cols-1 justify-items-center gap-2" aria-describedby={`${descriptionId}${otp.error ? ` ${errorId}` : ""}`}>
          <OtpInput
            length={OTP_LENGTH}
            value={otp.code}
            onChange={otp.setCode}
            onComplete={(v) => void otp.verify(v)}
            invalid={!!otp.error}
            disabled={otp.locked || otp.verifying}
            autoFocus={autoFocus}
            aria-label={`${OTP_LENGTH}-digit verification code`}
            className="w-full max-w-full justify-center gap-2 min-[375px]:gap-3 [&_input]:size-12 min-[375px]:[&_input]:size-14 [&_input]:text-xl min-[375px]:[&_input]:text-2xl [&_input]:font-bold"
          />
          <div className="min-h-5">
            {otp.error && (
              <p id={errorId} role="alert" className="text-center text-sm font-medium text-destructive">
                {otp.error}
              </p>
            )}
          </div>
        </div>

        <p className={cn("flex flex-wrap items-center justify-center gap-1.5 text-center text-sm", otp.expired ? "font-medium text-destructive" : "text-ink-600")} aria-live="off">
          <Timer className="size-4" aria-hidden />
          {otp.expired ? "Code expired. Request a new code." : <>Code expires in <span className="font-mono font-semibold tabular-nums">{clock(otp.expiresIn)}</span></>}
        </p>

        <SubmitButton loading={otp.verifying} disabled={otp.locked || otp.expired || otp.code.length !== OTP_LENGTH}>
          Verify OTP
        </SubmitButton>
      </form>

      <div className="mt-4 grid gap-2 text-sm">
        <p className="text-center text-ink-600">
          Didn&apos;t receive the code?{" "}
          <Button
            type="button"
            variant="link"
            size="sm"
            className="h-auto p-0 font-semibold"
            loading={otp.resending}
            aria-disabled={otp.cooldown > 0 || undefined}
            onClick={() => void otp.resend()}
            leftIcon={<RotateCw />}
          >
            {otp.cooldown > 0 ? `Resend OTP in ${clock(otp.cooldown)}` : "Resend OTP"}
          </Button>
        </p>
        {(onChangeEmail || onBack) && (
          <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
            {onChangeEmail && (
              <Button type="button" variant="link" size="sm" className="h-auto p-0 text-ink-600" leftIcon={<PencilLine />} onClick={onChangeEmail}>
                Change Email Address
              </Button>
            )}
            {onBack && (
              <Button type="button" variant="link" size="sm" className="h-auto p-0 text-ink-600" leftIcon={<ArrowLeft />} onClick={onBack}>
                {backLabel}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
