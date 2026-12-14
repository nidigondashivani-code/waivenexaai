"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Eyebrow, IconTile, Logo, cn } from "@wavenexa/ui-components";
import { matchesPrefix, routes } from "@/config/routes";

/**
 * Authentication layout: the logo above a single column on plain white.
 * Rendered once by app/(auth)/layout.tsx, so it stays mounted while users move between
 * sign-in, sign-up, verification and onboarding. The onboarding wizard gets a wider column.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const wide = matchesPrefix(usePathname(), routes.onboarding);
  return (
    <div className="flex min-h-svh flex-col items-center bg-white px-4 py-10 sm:justify-center sm:py-16">
      <Link href="/" aria-label="WaveNexa AI home" className="mb-8 rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
        <Logo size="md" />
      </Link>
      <main id="main" className={cn("w-full rounded-2xl border border-border bg-card p-6 sm:p-8", wide ? "max-w-[640px]" : "max-w-[440px]")}>
        {children}
      </main>
    </div>
  );
}

/** Title + description at the top of every auth card, with an optional icon and kicker. */
export function AuthHeading({
  icon,
  kicker,
  title,
  highlight,
  description,
}: {
  icon?: React.ReactNode;
  kicker?: string;
  title: string;
  /** Second half of the title. */
  highlight?: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      {kicker && (
        <div className="mb-4 flex items-center gap-2.5">
          {icon && <IconTile size="xs">{icon}</IconTile>}
          <Eyebrow dot={false}>{kicker}</Eyebrow>
        </div>
      )}
      <h1 className="text-2xl font-bold tracking-tight">
        {title}
        {highlight && ` ${highlight}`}
      </h1>
      {description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
  );
}
