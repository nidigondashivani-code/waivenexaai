import { branding } from "@/config/branding";
import { Logo } from "@/components/branding/Logo";
import * as React from "react";
import { Link, usePathname } from "@/shared/controllers/router";
import * as m from "framer-motion/m";
import { useReducedMotion } from "framer-motion";
import { SiteIcon } from "@/shared/views/icons";
import { ArrowRight, ChevronDown, Menu } from "lucide-react";
import {
  Button, cn, Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger,
} from "@wavenexa/ui";
import { appLinks, navLinks, products } from "@/config/site";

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
  const pathname = usePathname();
  const [active, setActive] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (pathname !== "/") {
      setActive(null);
      return;
    }

    let frame = 0;
    const update = () => {
      frame = 0;
      // Read live positions because Pricing and FAQ mount after the navbar.
      const marker = Math.max(96, window.innerHeight * 0.35);
      let current = ids[0] ?? null;
      for (const id of ids) {
        const section = document.getElementById(id);
        if (section && section.getBoundingClientRect().top <= marker) current = id;
      }
      setActive(current);
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    update();
    return () => {
      observer.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      cancelAnimationFrame(frame);
    };
  }, [ids, pathname]);
  return active;
}

const sectionOf = (href: string) => href.split("#")[1] ?? "";
const sectionIds = navLinks.map((l) => sectionOf(l.href));

/** Public site actions remain consistent for signed-in and signed-out visitors. */
function NavActions({ mobile = false }: { mobile?: boolean }) {
  const Wrap = mobile ? SheetClose : React.Fragment;
  const wrapProps = mobile ? { asChild: true } : {};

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

function ProductsMenu({ mobile = false, active = false, open, onOpen, onSelect }: {
  mobile?: boolean;
  active?: boolean;
  open: boolean;
  onOpen: (open: boolean) => void;
  onSelect: () => void;
}) {
  const id = React.useId();
  const root = React.useRef<HTMLDivElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const reduce = useReducedMotion();

  React.useEffect(() => {
    if (!open) return;
    function outside(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) onOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onOpen(false);
      trigger.current?.focus();
    }
    document.addEventListener("pointerdown", outside, true);
    window.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      window.removeEventListener("keydown", escape, true);
    };
  }, [open, onOpen]);

  return (
    <div ref={root} className="relative" onBlur={event => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) onOpen(false);
    }}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={open}
        aria-current={active ? "location" : undefined}
        aria-controls={id}
        onClick={() => onOpen(!open)}
        className={cn(
          "relative z-10 flex items-center font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          mobile ? "w-full justify-between rounded-lg px-3 py-3 text-base" : "rounded-full px-3.5 py-2 text-sm",
          open || (mobile && active) ? "bg-primary-soft text-primary" : active ? "text-primary" : mobile ? "text-foreground" : "text-muted-foreground hover:text-foreground",
        )}
      >
        Products
        <ChevronDown aria-hidden className={cn(
          "motion-safe:transition-transform motion-safe:duration-200",
          mobile ? "size-4" : "absolute -right-0.5 size-3.5",
          open && "rotate-180",
        )} />
      </button>
      <m.ul
        id={id}
        aria-label="Products"
        inert={!open}
        initial={false}
        animate={{ opacity: open ? 1 : 0, y: open || reduce ? 0 : -8 }}
        transition={{ duration: reduce ? 0 : open ? 0.21 : 0.15, ease: "easeOut" }}
        className={cn(
          "z-30 overflow-y-auto overscroll-contain rounded-2xl border border-primary/10 bg-white p-2 shadow-[0_16px_48px_-12px_rgb(11_42_111/0.26)]",
          mobile ? open ? "relative mt-1 shadow-none" : "hidden" : "absolute top-full left-1/2 mt-3 w-80 max-w-[calc(100vw-2rem)] -translate-x-1/2 max-h-[calc(100dvh-6rem)]",
          !open && "pointer-events-none",
        )}
      >
        {products.map((product, index) => (
          <m.li
            key={product.id}
            initial={false}
            animate={{ opacity: open ? 1 : 0, y: open || reduce ? 0 : -5 }}
            transition={{ duration: reduce ? 0 : 0.16, delay: open && !reduce ? index * 0.032 : 0, ease: "easeOut" }}
          >
            <Link
              href={product.href}
              onClick={onSelect}
              className="group flex items-center gap-3 rounded-xl px-2.5 py-2 text-sm font-semibold text-primary transition-colors hover:bg-sky-50 focus-visible:bg-sky-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-300"
            >
              <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-xl bg-brand-gradient text-white shadow-sm motion-safe:transition-transform motion-safe:duration-200 motion-safe:group-hover:translate-x-0.5 motion-safe:group-hover:scale-105">
                <SiteIcon name={product.icon} className="size-4" />
              </span>
              {product.name}
            </Link>
          </m.li>
        ))}
      </m.ul>
    </div>
  );
}

export function Navbar() {
  const [desktopOpen, setDesktopOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  function toggleSheet(open: boolean) {
    setSheetOpen(open);
    setMobileOpen(false);
  }

  React.useEffect(() => {
    const large = window.matchMedia("(min-width: 64rem)");
    function reset() {
      setDesktopOpen(false);
      toggleSheet(false);
    }
    large.addEventListener("change", reset);
    return () => large.removeEventListener("change", reset);
  }, []);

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
        <Link href="/" aria-label={`${branding.name} home`} className="rounded-lg focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40">
          <Logo />
        </Link>

        <ul className="hidden items-center gap-1 lg:flex">
          {navLinks.map((link) => {
            const isActive = active === sectionOf(link.href);
            return (
              <li key={link.href} className="relative">
                {link.href === "/#products" ? (
                  <ProductsMenu active={isActive} open={desktopOpen} onOpen={setDesktopOpen} onSelect={() => setDesktopOpen(false)} />
                ) : (
                  <Link
                    href={link.href}
                    aria-current={isActive ? "location" : undefined}
                    className={cn(
                      "relative z-10 block rounded-full px-3.5 py-2 text-sm font-medium transition-colors",
                      "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40",
                      isActive ? "text-primary" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {link.label}
                  </Link>
                )}
                {isActive && (
                  <m.span
                    layoutId="nav-active"
                    aria-hidden
                    className="pointer-events-none absolute inset-0 rounded-full bg-primary-soft/70"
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

        <Sheet open={sheetOpen} onOpenChange={toggleSheet}>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" className="lg:hidden motion-safe:transition-transform data-[state=open]:rotate-90" aria-label="Open menu">
              <Menu />
            </Button>
          </SheetTrigger>
          <SheetContent side="right" className="w-[min(88vw,22rem)] overflow-y-auto overscroll-contain [overflow-wrap:anywhere] bg-white">
            <SheetHeader>
              <SheetTitle>
                <Logo />
              </SheetTitle>
              <SheetDescription className="sr-only">Site navigation</SheetDescription>
            </SheetHeader>
            <ul className="mt-2 flex shrink-0 flex-col gap-1 px-4">
              {navLinks.map((link) => (
                <li key={link.href}>
                  {link.href === "/#products" ? (
                    <ProductsMenu mobile active={active === "products"} open={mobileOpen} onOpen={setMobileOpen} onSelect={() => toggleSheet(false)} />
                  ) : (
                    <SheetClose asChild>
                      <Link href={link.href} aria-current={active === sectionOf(link.href) ? "location" : undefined} className="block rounded-lg px-3 py-3 text-base font-medium text-foreground hover:bg-muted aria-[current=location]:bg-primary-soft aria-[current=location]:text-primary">
                        {link.label}
                      </Link>
                    </SheetClose>
                  )}
                </li>
              ))}
            </ul>
            <div className="mt-auto flex shrink-0 flex-col gap-2 p-4">
              <NavActions mobile />
            </div>
          </SheetContent>
        </Sheet>
      </nav>
    </header>
  );
}
