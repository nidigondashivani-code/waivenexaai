import * as React from "react";
import { Alert } from "@wavenexa/ui";
import { useAuth } from "@/controllers/providers/auth-provider";
import { OtpVerificationCard } from "@/modules/authentication/components/OtpVerificationCard";
import { useOtpVerification } from "@/modules/authentication/hooks/use-otp-verification";
import { Link, useRouter, useSearchParams } from "@/shared/controllers/router";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

/**
 * Email verification outside the sign-up card: an unverified account that tried to sign in (the login
 * page has just sent a fresh code), or a Microsoft sign-in whose address still has to be proven.
 */
function VerifyEmail({ email }: { email: string }) {
  const router = useRouter();
  const { provider } = useAuth();
  const otp = useOtpVerification(email);
  return (
    <>
      {provider === "mock" && <Alert variant="info" className="mb-4" title="Development mode: no email is sent. Use the code 1234." />}
      <OtpVerificationCard otp={otp} onBack={() => router.push("/login")} backLabel="Back to Sign In" />
    </>
  );
}

function VerifyEmailRoute() {
  const email = useSearchParams().get("email")?.trim().toLowerCase() ?? "";
  if (!email) {
    return (
      <Alert variant="warning" title="Missing email address">
        Start from <Link href="/register" className="underline">registration</Link> or <Link href="/login" className="underline">sign in</Link>.
      </Alert>
    );
  }
  // Keyed by email so a different address starts with fresh timers.
  return <VerifyEmail key={email} email={email} />;
}

export default function VerifyEmailPage() {
  return (
    <React.Suspense fallback={<AuthFormSkeleton fields={1} />}>
      <VerifyEmailRoute />
    </React.Suspense>
  );
}
