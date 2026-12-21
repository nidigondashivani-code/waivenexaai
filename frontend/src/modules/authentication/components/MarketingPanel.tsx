import * as React from "react";
import { cn } from "@wavenexa/ui";
import { BrandFooter } from "@/components/branding/BrandFooter";
import { HEADLINE } from "../constants";
import { BrandLogo } from "./BrandLogo";
import { FeatureList } from "./FeatureList";
import { StatsCards } from "./StatsCards";

/**
 * Brand card of the authentication screens: centered logo, headline and description, then the feature
 * grid and (verified) platform figures. Phones get a compact version above the form: the headline only on
 * sign-in / sign-up, the logo only on the steps in the middle of a task (`logoOnly`).
 */
export const MarketingPanel = React.memo(function MarketingPanel({ logoOnly = false }: { logoOnly?: boolean }) {
  return (
    <div className="auth-glass flex w-full min-w-0 [overflow-wrap:anywhere] flex-col gap-5 rounded-3xl p-5 sm:p-7 lg:gap-7 lg:p-9 xl:p-10">
      <div className="flex flex-col items-center text-center">
        <BrandLogo />
        <div className={cn(logoOnly ? "hidden md:block" : "block")}>
          <h2 className="mt-4 text-xl min-[375px]:text-2xl font-extrabold text-balance sm:text-3xl lg:mt-6 lg:text-4xl xl:text-[2.75rem] xl:leading-tight">
            {HEADLINE[0]} <span className="auth-gradient-text">{HEADLINE[1]}</span>
          </h2>
          <div className="[&_footer]:mx-auto [&_footer]:mt-2 [&_footer]:text-balance">
            <BrandFooter />
          </div>
        </div>
      </div>
      <div className="hidden flex-col gap-4 md:flex lg:gap-5">
        <FeatureList />
        <StatsCards />
      </div>
    </div>
  );
});
