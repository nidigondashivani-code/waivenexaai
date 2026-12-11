"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Avatar, AvatarGroup, Eyebrow, IconTile, Logo, Reveal, cn } from "@wavenexa/ui-components";
import { LockKeyhole } from "lucide-react";
import { matchesPrefix, routes } from "@/config/routes";

/**
 * Authentication layout: brand story on the left (desktop), the auth card on the right.
 * Rendered once by app/(auth)/layout.tsx, so it stays mounted while users move between
 * sign-in, sign-up, verification and onboarding. The onboarding wizard gets a wider card.
 */
export function AuthShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const wide = matchesPrefix(pathname, routes.onboarding);
  const compactRegister = matchesPrefix(pathname, routes.register);
  return (
    <div className="relative flex min-h-svh flex-col bg-background bg-mesh">
      <header className="flex h-16 items-center justify-between px-5 sm:px-8">
        <Link href="/" aria-label="WaveNexa AI home">
          <Logo size="sm" />
        </Link>
        <div className="flex items-center gap-4 text-xs text-muted-foreground">
          <span className="hidden items-center gap-2 sm:flex">
            <span className="size-1.5 rounded-full bg-success" /> All systems operational
          </span>
        </div>
      </header>

      <main
        id="main"
        className={cn(
          "mx-auto grid w-full max-w-6xl flex-1 items-center gap-12 px-4 pb-10 pt-4 sm:px-8 lg:gap-20",
          wide ? "lg:grid-cols-[1fr_minmax(0,600px)]" : "lg:grid-cols-[1fr_minmax(0,480px)]",
        )}
      >
        <section className="hidden max-w-lg lg:block">
          <Eyebrow>Enterprise AI voice CRM</Eyebrow>
          <h1 className="mt-5 text-5xl font-extrabold leading-[1.04] tracking-[-0.045em] xl:text-6xl">
            Turn every conversation <span className="text-gradient">into momentum.</span>
          </h1>
          <p className="mt-5 max-w-md text-base leading-relaxed text-muted-foreground">
            Voice intelligence, automation and customer context, orchestrated in one workspace.
          </p>
          <div className="mt-10 flex items-center gap-4">
            <AvatarGroup max={3}>
              {["Jordan Diaz", "Asha Kumar", "Mia Svensson", "Leo Park"].map((n) => (
                <Avatar key={n} name={n} size="sm" />
              ))}
            </AvatarGroup>
            <div className="text-sm">
              <div className="font-bold">4,000+ teams</div>
              <div className="text-xs text-muted-foreground">building their unfair advantage</div>
            </div>
          </div>
        </section>

        <div className={cn("mx-auto w-full", wide ? "max-w-[600px]" : "max-w-[480px]")}>
          <Reveal preset="fadeUp">
            <div className={cn("rounded-3xl border border-border/70 bg-card shadow-xl", compactRegister ? "p-5 sm:px-10 sm:py-5" : "p-6 sm:p-10")}>{children}</div>
          </Reveal>
          <footer className="mt-5 flex flex-wrap items-center gap-4 px-1 text-xs text-muted-foreground">
            <span>© {new Date().getFullYear()} WaveNexa AI</span>
            <a href="#" className="hover:text-foreground">Privacy</a>
            <a href="#" className="hover:text-foreground">Terms</a>
            <span className="ml-auto hidden items-center gap-1.5 sm:flex">
              <LockKeyhole className="size-3" /> Encrypted &amp; secure
            </span>
          </footer>
        </div>
      </main>
    </div>
  );
}

/** Kicker + title + description at the top of every auth card. */
export function AuthHeading({
  icon,
  kicker,
  title,
  highlight,
  description,
}: {
  icon: React.ReactNode;
  kicker: string;
  title: string;
  highlight?: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-5">
      <div className="flex items-center gap-2.5">
        <IconTile size="xs">{icon}</IconTile>
        <Eyebrow dot={false}>{kicker}</Eyebrow>
      </div>
      <h2 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl">
        {title} {highlight && <span className="text-gradient">{highlight}</span>}
      </h2>
      {description && <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
  );
}
