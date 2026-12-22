import { Link } from "@/shared/controllers/router";
import { ArrowRight, CalendarDays, ChevronRight, ShieldCheck } from "lucide-react";
import { Button, Reveal } from "@wavenexa/ui";
import { Kicker } from "@/app/marketing/views/components/section";
import type { PlatformModule } from "@/config/modules";
import { loginUrl, routes } from "@/config/routes";
import { SiteIcon } from "@/shared/views/icons";
import type { FeaturePageContent } from "@/app/marketing/models/constants/feature-pages";
import { appLinks } from "@/config/site";
import { ModuleVisual } from "./module-visual";

const linkFocus = "rounded-sm focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40";

/** Breadcrumb, the page's only h1, CTAs for new and returning customers, and the product visual. */
export function FeatureHero({ mod, content }: { mod: PlatformModule; content: FeaturePageContent }) {
  const { hero } = content;
  return (
    <section aria-labelledby="feature-title" className="relative overflow-hidden pt-[calc(var(--nav-height)+2rem)] pb-16 sm:pb-20 lg:pt-[calc(var(--nav-height)+3rem)]">
      <div aria-hidden className="bg-aurora absolute inset-0 -z-10" />
      <div aria-hidden className="bg-dot-grid mask-fade-b absolute inset-x-0 top-0 -z-10 h-[560px] opacity-60" />

      <div className="container-site">
        <nav aria-label="Breadcrumb">
          <ol className="flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
            <li>
              <Link href={routes.features} className={`${linkFocus} transition-colors hover:text-primary`}>
                Products
              </Link>
            </li>
            <li aria-hidden>
              <ChevronRight className="size-3.5" />
            </li>
            <li>
              <span aria-current="page" className="font-medium text-foreground">
                {mod.name}
              </span>
            </li>
          </ol>
        </nav>

        <div className="mt-8 grid grid-cols-1 items-center gap-10 sm:gap-14 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-12">
          <div className="flex flex-col items-start">
            <Reveal className="flex items-center gap-3">
              <span aria-hidden className="grid size-10 place-items-center rounded-xl bg-brand-gradient text-white shadow-glow">
                <SiteIcon name={mod.icon} className="size-5" />
              </span>
              <Kicker>{hero.eyebrow}</Kicker>
            </Reveal>

            <Reveal preset="rise">
              <h1
                id="feature-title"
                className="mt-6 text-balance text-[clamp(1.8rem,8vw,2.4rem)] [overflow-wrap:anywhere] font-extrabold leading-[1.06] tracking-[-0.04em] text-foreground sm:text-5xl lg:text-[3.5rem]"
              >
                {hero.title} <span className="text-gradient">{hero.highlight}</span>
              </h1>
            </Reveal>

            <Reveal preset="rise">
              <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">{hero.lead}</p>
            </Reveal>

            <Reveal delay={0.18} className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
              <Button asChild size="lg" rightIcon={<ArrowRight />}>
                <Link href={routes.register}>Start Your 2-Day Free Trial</Link>
              </Button>
              <Button asChild size="lg" variant="outline" leftIcon={<CalendarDays className="text-primary" />}>
                <a href={appLinks.sales}>Book a demo</a>
              </Button>
            </Reveal>

            <Reveal delay={0.24} className="mt-5 flex flex-col gap-2 text-sm text-muted-foreground">
              <p>
                Already a customer?{" "}
                <Link href={mod.dashboardPath ? loginUrl(mod.dashboardPath) : routes.login} className={`${linkFocus} font-semibold text-primary underline-offset-4 hover:underline`}>
                  {mod.dashboardPath ? `Log in to open ${mod.name}` : "Log in"}
                </Link>
              </p>
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <ShieldCheck aria-hidden className="size-4 shrink-0 text-success" />
                <span>2-day free trial · No credit card · SOC 2 Type II</span>
              </p>
            </Reveal>
          </div>

          <Reveal delay={0.1} preset="scaleIn" className="relative">
            <div aria-hidden className="absolute inset-6 -z-10 rounded-[2rem] bg-primary/15 blur-3xl" />
            <ModuleVisual id={mod.id} />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
