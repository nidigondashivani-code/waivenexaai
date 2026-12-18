import type * as React from "react";
import { BrandFooter } from "@/components/branding/BrandFooter";
import { BrandHeader } from "@/components/branding/BrandHeader";
import { matchesPrefix, routes } from "@/config/routes";
import { Link, usePathname } from "@/shared/controllers/router";
import { AuthCard } from "./AuthCard";
import { MarketingPanel } from "./MarketingPanel";
import "../styles/auth.css";

/**
 * Split-screen authentication layout: marketing panel and card, stacked on phones.
 * Rendered once by src/layouts/auth-layout.tsx, so it stays mounted while users move between sign-in,
 * sign-up and verification. The setup wizard needs the width, so it gets a single centered column.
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

  const entry = pathname === routes.login || pathname === routes.register;
  return (
    <div className="auth-theme grid min-h-svh content-start md:grid-cols-2 md:content-stretch lg:grid-cols-[55fr_45fr]">
      <aside aria-label="About the platform" className="flex items-center px-4 pt-8 sm:px-8 md:px-6 md:py-10 lg:px-12 xl:px-16">
        <MarketingPanel logoOnly={!entry} />
      </aside>
      <main id="main" className="flex items-center justify-center px-4 py-8 sm:px-8 md:px-6 md:py-10 lg:px-10">
        <AuthCard className="max-w-[480px]">{children}</AuthCard>
      </main>
    </div>
  );
}
