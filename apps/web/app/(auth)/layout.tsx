import { AuthShell } from "@/components/auth/auth-shell";

/** Authentication layout: sign-in, sign-up, email verification, password reset, OAuth and onboarding. */
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <AuthShell>{children}</AuthShell>;
}
