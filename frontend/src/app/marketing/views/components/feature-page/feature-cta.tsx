import { Link } from "@/shared/controllers/router";
import { ArrowRight, Check, LogIn } from "lucide-react";
import { Button, Reveal } from "@wavenexa/ui";
import type { PlatformModule } from "@/config/modules";
import { loginUrl, routes } from "@/config/routes";

const assurances = ["2-day free trial", "No credit card required", "Live in under 2 weeks"];

/**
 * Closing call to action. With a module, "Log in" lands returning customers straight in that
 * module; without one (the overview page) it goes to the dashboard.
 */
export function FeatureCta({ mod }: { mod?: PlatformModule }) {
  const title = mod ? `Put ${mod.name} to work` : "Start with one product,";
  const highlight = mod ? "this week." : "grow into the platform.";
  const lead = mod
    ? `Start a free trial with ${mod.name} switched on, or log in and open it in your workspace now.`
    : "Switch on the products you need today and add the rest as you grow. Everything shares one set of agents, customer memory and analytics.";

  return (
    <section id="get-started" aria-labelledby="get-started-title" className="relative py-20 sm:py-24">
      <div className="container-site">
        <Reveal inView preset="scaleIn">
          <div className="relative overflow-hidden rounded-[2rem] border border-primary/15 bg-gradient-to-br from-primary-soft via-white to-sky-brand-50 px-6 py-16 text-center sm:px-12 lg:py-20">
            <div aria-hidden className="bg-dot-grid absolute inset-0 opacity-60 [mask-image:radial-gradient(60%_60%_at_50%_50%,#000,transparent)]" />
            <div aria-hidden className="absolute -left-20 -top-20 size-72 rounded-full bg-primary/20 blur-3xl" />
            <div aria-hidden className="absolute -bottom-24 -right-16 size-72 rounded-full bg-sky-brand-400/25 blur-3xl" />

            <div className="relative mx-auto flex max-w-2xl flex-col items-center">
              <h2 id="get-started-title" className="text-balance text-3xl font-extrabold tracking-[-0.03em] text-foreground sm:text-5xl">
                {title} <span className="text-gradient">{highlight}</span>
              </h2>
              <p className="mt-5 text-pretty text-base text-muted-foreground sm:text-lg">{lead}</p>
              <div className="mt-9 flex w-full flex-col justify-center gap-3 sm:w-auto sm:flex-row">
                <Button asChild size="xl" rightIcon={<ArrowRight />}>
                  <Link href={routes.register}>Start Your 2-Day Free Trial</Link>
                </Button>
                <Button asChild size="xl" variant="outline" leftIcon={<LogIn className="text-primary" />}>
                  <Link href={mod?.dashboardPath ? loginUrl(mod.dashboardPath) : routes.login}>{mod?.dashboardPath ? `Log in to open ${mod.name}` : "Log in"}</Link>
                </Button>
              </div>
              <ul className="mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                {assurances.map((a) => (
                  <li key={a} className="flex items-center gap-1.5">
                    <Check aria-hidden className="size-4 text-success" />
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
