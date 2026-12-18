import * as React from "react";
import { Outlet } from "react-router";
import { AuthShell } from "@/features/authentication/views/components/auth-shell";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

/** Authentication layout: sign-in, sign-up, email verification, password reset, OAuth and onboarding. */
export default function AuthLayout() {
  return (
    <AuthShell>
      {/* Route-level Suspense fallback inside the auth card (sign in, register, password reset…). */}
      <React.Suspense fallback={<AuthFormSkeleton />}>
        <Outlet />
      </React.Suspense>
    </AuthShell>
  );
}
