import * as React from "react";
import { cn, useMediaQuery } from "@wavenexa/ui";
import { BrandFooter } from "@/components/branding/BrandFooter";
import { HEADLINE } from "../constants";
import { BrandLogo } from "./BrandLogo";
import { FeatureList } from "./FeatureList";
import { StatsCards } from "./StatsCards";

// Only shown on wide screens, so phones and tablets never download it.
const DashboardPreview = React.lazy(() => import("./DashboardPreview"));

/**
 * Brand side of the authentication screens. With `logoOnly`, phones get just the logo: used for the
 * steps in the middle of a task (entering a code, resetting a password), where the form comes first.
 */
export const MarketingPanel = React.memo(function MarketingPanel({ logoOnly = false }: { logoOnly?: boolean }) {
  const showPreview = useMediaQuery("(min-width: 64rem)");
  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 animate-in fade-in-0 duration-500 motion-safe:slide-in-from-left-4 lg:gap-7">
      <BrandLogo />
      <div className={cn("flex-col gap-6 lg:gap-7", logoOnly ? "hidden md:flex" : "flex")}>
        <div>
          <h2 className="text-3xl font-extrabold text-balance lg:text-4xl xl:text-5xl">
            {HEADLINE[0]} <span className="auth-gradient-text">{HEADLINE[1]}</span>
          </h2>
          <BrandFooter />
        </div>
        <FeatureList />
        <StatsCards />
        {showPreview && (
          <React.Suspense fallback={<div className="h-65" />}>
            <DashboardPreview />
          </React.Suspense>
        )}
      </div>
    </div>
  );
});
