import { Link } from "@/shared/controllers/router";
import { ArrowRight, PlayCircle, ShieldCheck } from "lucide-react";
import { Button, Reveal } from "@wavenexa/ui";
import { AiEcosystem } from "@/app/marketing/views/components/visuals/ai-ecosystem";
import { Kicker } from "@/app/marketing/views/components/section";
import { appLinks, heroStats } from "@/config/site";

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pt-[calc(var(--nav-height)+3rem)] pb-16 sm:pb-24 lg:pt-[calc(var(--nav-height)+4.5rem)]">
      <div aria-hidden className="bg-aurora absolute inset-0 -z-10" />
      <div aria-hidden className="bg-dot-grid mask-fade-b absolute inset-x-0 top-0 -z-10 h-[620px] opacity-60" />

      <div className="container-site grid items-center gap-14 lg:grid-cols-[1.05fr_1fr] lg:gap-10">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <Reveal>
            <a href="#products" className="group inline-flex">
              <Kicker className="transition-colors group-hover:border-primary/35">
                <span className="hidden sm:inline">New ·</span> Voice agents in 70+ languages
                <ArrowRight aria-hidden className="size-3 transition-transform group-hover:translate-x-0.5" />
              </Kicker>
            </a>
          </Reveal>

          <Reveal preset="rise">
            <h1
              id="hero-title"
              className="mt-6 text-balance text-[2.6rem] font-extrabold leading-[1.04] tracking-[-0.04em] text-foreground sm:text-6xl lg:text-[4.1rem]"
            >
              AI agents that talk, chat and <span className="text-gradient">get work done.</span>
            </h1>
          </Reveal>

          <Reveal preset="rise">
            <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              WaveNexa AI unifies voice agents, WhatsApp automation, knowledge-grounded answers and workflows in one
              secure platform, so every customer gets an instant, accurate, human-quality experience.
            </p>
          </Reveal>

          <Reveal delay={0.18} className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button asChild size="lg" rightIcon={<ArrowRight />}>
              <Link href={appLinks.signUp}>Start free trial</Link>
            </Button>
            <Button asChild size="lg" variant="outline" leftIcon={<PlayCircle className="text-primary" />}>
              <Link href={appLinks.demo}>Book a demo</Link>
            </Button>
          </Reveal>

          <Reveal delay={0.24}>
            <p className="mt-5 flex items-center gap-2 text-sm text-muted-foreground">
              <ShieldCheck aria-hidden className="size-4 text-success" />
              14-day free trial · No credit card · SOC 2 Type II
            </p>
          </Reveal>

          <Reveal delay={0.3} className="mt-12 w-full">
            <dl className="grid grid-cols-3 divide-x divide-primary/10 rounded-2xl border border-primary/10 bg-white/60 py-4 backdrop-blur">
              {heroStats.map((s) => (
                <div key={s.label} className="flex flex-col-reverse items-center gap-1 px-2 text-center">
                  <dt className="text-[11px] leading-tight text-muted-foreground sm:text-xs">{s.label}</dt>
                  <dd className="text-lg font-extrabold tracking-tight text-foreground sm:text-2xl">{s.value}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </div>

        <div className="relative px-6 sm:px-10 lg:px-4">
          <AiEcosystem />
        </div>
      </div>
    </section>
  );
}
