"use client";

import * as React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, LayoutDashboard, Menu } from "lucide-react";
import {
  Button, cn, Logo, Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@wavenexa/ui-components";
import { useAuth } from "@/lib/auth/auth-provider";
import { appLinks, navLinks } from "@/lib/site";

function useScrolled(threshold = 8) {
  const [scrolled, setScrolled] = React.useState(false);
  React.useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > threshold);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [threshold]);
  return scrolled;
}

/** Highlights the nav link whose section is currently in view. */
function useActiveSection(ids: readonly string[]) {
  const [active, setActive] = React.useState<string | null>(null);
  React.useEffect(() => {
    const els = ids.map((id) => document.getElementById(id)).filter((el): el is HTMLElement => !!el);
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible) setActive(visible.target.id);
      },
      { rootMargin: "-40% 0px -55% 0px", threshold: [0, 0.25, 0.5] },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ids]);
  return active;
}

const sectionOf = (href: string) => href.split("#")[1] ?? "";
const sectionIds = navLinks.map((l) => sectionOf(l.href));

/** Sign in / Get started for visitors; a dashboard shortcut once signed in. */
function NavActions({ mobile = false }: { mobile?: boolean }) {
  const { status } = useAuth();
  const Wrap = mobile ? SheetClose : React.Fragment;
  const wrapProps = mobile ? { asChild: true } : {};

  if (status === "authenticated") {
    return (
      <Wrap {...wrapProps}>
        <Button asChild size={mobile ? "md" : "sm"} fullWidth={mobile} leftIcon={<LayoutDashboard />}>
          <Link href={appLinks.dashboard}>Open dashboard</Link>
        </Button>
      </Wrap>
    );
  }

  return (
    <>
      <Wrap {...wrapProps}>
        <Button asChild variant={mobile ? "outline" : "ghost"} size={mobile ? "md" : "sm"} fullWidth={mobile}>
          <Link href={appLinks.signIn}>Sign in</Link>
        </Button>
      </Wrap>
      <Wrap {...wrapProps}>
        <Button asChild size={mobile ? "md" : "sm"} fullWidth={mobile} rightIcon={<ArrowRight />}>
          <Link href={appLinks.signUp}>{mobile ? "Get started free" : "Get started"}</Link>
        </Button>
      </Wrap>
    </>
  );
}

export function Navbar() {
  const scrolled = useScrolled();
  const active = useActiveSection(sectionIds);

  return (
    <header
      className={cn(
        "fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow,border-color] duration-300",
        scrolled ? "glass border-b border-primary/10 shadow-[0_8px_30px_-18px_rgb(30_64_175/0.35)]" : "border-b border-transparent",
      )}
    >
      <nav aria-label="Main" className="container-site flex h-[var(--nav-height)] items-center justify-between gap-6">
        <Link href="/" aria-label="WaveNexa AI home" className="rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => {
            const isActive = active === sectionOf(link.href);
            return (
              <li key={link.href} className="relative">
                <Link
                  href={link.href}
                  aria-current={isActive ? "true" : undefined}
                  className={cn(
                    "relative z-10 block rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                    "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                    isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {link.label}
                </Link>
                {isActive && (
                  <motion.span
                    layoutId="nav-active"
                    aria-hidden
                    className="absolute inset-0 rounded-full bg-primary-soft/70"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                  />
                )}
              </li>
            );
          })}
        </ul>

        <div className="hidden items-center gap-2 lg:flex">
          <NavActions />
        </div>

        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon-sm" className="lg:hidden" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(88vw,22rem)] bg-white">
            <SheetHeader>
              <SheetTitle>
                <Logo />
              </SheetTitle>
              <SheetDescription className="sr-only">Site navigation</SheetDescription>
            </SheetHeader>
            <ul className="mt-2 flex flex-col gap-1 px-4">
              {navLinks.map((link) => (
                <li key={link.href}>
                  <SheetClose asChild>
                    <Link href={link.href} className="block rounded-lg px-3 py-3 text-base font-medium text-foreground hover:bg-muted">
                      {link.label}
                    </Link>
                  </SheetClose>
                </li>
              ))}
            </ul>
            <div className="mt-auto flex flex-col gap-2 p-4">
              <NavActions mobile />
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </header>
  );
}
