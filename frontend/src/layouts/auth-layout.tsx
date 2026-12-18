import * as React from "react";
import { Outlet } from "react-router";
import { AuthLayout as SplitLayout } from "@/modules/authentication/components/AuthLayout";
import { AuthFormSkeleton } from "@/shared/views/components/lazy";

/** Authentication layout: sign-in, sign-up, email verification, password reset, OAuth and onboarding. */
export default function AuthLayout() {
  return (
    <SplitLayout>
      {/* Route-level Suspense fallback inside the auth card (sign in, register, password reset…). */}
      <React.Suspense fallback={<AuthFormSkeleton />}>
        <Outlet />
      </React.Suspense>
    </SplitLayout>
  );
}
