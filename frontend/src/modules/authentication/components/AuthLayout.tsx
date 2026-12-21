import type * as React from "react";
import { cn } from "@wavenexa/ui";
import { BrandFooter } from "@/components/branding/BrandFooter";
import { BrandHeader } from "@/components/branding/BrandHeader";
import { matchesPrefix, routes } from "@/config/routes";
import { Link, usePathname } from "@/shared/controllers/router";
import { AuthCard } from "./AuthCard";
import { AuthFlipCard, type AuthSide } from "./AuthFlipCard";
import { MarketingPanel } from "./MarketingPanel";
import "../styles/auth.css";

/**
 * Slides a card in from one side as it fades in. A CSS animation (transform and opacity only, see
 * .auth-enter-* in auth.css): it plays once when the card first mounts, and no re-render, validation or
 * route change between sign-in and sign-up can restart it, because the layout stays mounted.
 */
function EntryCard({ from, className, children }: { from: "left" | "right"; className?: string; children: React.ReactNode }) {
  return <div className={cn(from === "left" ? "auth-enter-left" : "auth-enter-right", className)}>{children}</div>;
}

/**
 * Authentication layout: a brand card and an authentication card side by side, centered in the viewport
 * (stacked on phones and tablets). Rendered once by src/layouts/auth-layout.tsx, so it stays mounted while
 * people move between sign-in, sign-up and verification. On /login and /register the layout shows the
 * flip card itself (both faces at once), so the route pages render nothing. The setup wizard needs the
 * width, so it gets a single centered column.
 */
export function AuthLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  if (matchesPrefix(pathname, routes.onboarding)) {
    return (
      <div className="auth-theme flex min-h-svh flex-col items-center px-4 py-10 sm:justify-center sm:py-16">
        <Link href="/" className="mb-6 rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/60">
          <BrandHeader />
        </Link>
        <main id="main" className="w-full max-w-[640px]">
          <AuthCard>{children}</AuthCard>
        </main>
        <BrandFooter />
      </div>
    );
  }

  const side: AuthSide | null = pathname === routes.login ? "login" : pathname === routes.register ? "register" : null;
  return (
    <div className="auth-theme min-h-dvh overflow-x-clip">
      <div className="mx-auto flex min-h-dvh w-full max-w-[76rem] items-center px-4 py-5 sm:px-6 sm:py-8 lg:px-8">
        <div className="grid w-full min-w-0 grid-cols-1 items-center gap-4 sm:gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,27.5rem)] lg:gap-8 xl:gap-12">
          <EntryCard from="left" className="mx-auto w-full min-w-0 max-w-[27.5rem] md:max-w-2xl lg:max-w-none">
            <aside aria-label="About the platform">
              <MarketingPanel logoOnly={!side} />
            </aside>
          </EntryCard>
          <EntryCard from="right" className="mx-auto min-w-0 w-full max-w-[27.5rem]">
            <main id="main" className="@container w-full">
              {side ? <AuthFlipCard side={side} /> : <AuthCard>{children}</AuthCard>}
            </main>
          </EntryCard>
        </div>
      </div>
    </div>
  );
}
