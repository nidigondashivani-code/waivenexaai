import { CountUp } from "../count-up";
import { branding } from "@/config/branding";
import { routes } from "@/config/routes";
import { Link } from "@/shared/controllers/router";
import { ArrowRight, PlayCircle, ShieldCheck } from "lucide-react";
import { Button, Reveal } from "@wavenexa/ui";
import { AiEcosystem } from "@/app/marketing/views/components/visuals/ai-ecosystem";
import { Kicker } from "@/app/marketing/views/components/section";
import { appLinks, heroStats } from "@/config/site";
import { request } from "@/services/api/client";
import { useQuery } from "@tanstack/react-query";

type PublishedWebsiteContent = { sections?: Array<{ sectionName: string; publishedContent?: Record<string, unknown> }> };

async function fetchPublishedWebsiteContent() {
  try { return await request<PublishedWebsiteContent>("/website/content", { auth: false }); } catch { return null; }
}

export function Hero() {
  const { data: cms } = useQuery({ queryKey: ["public", "website-content"], queryFn: fetchPublishedWebsiteContent, staleTime: 60_000 });
  const hero = cms?.sections?.find((section) => section.sectionName.toLowerCase() === "hero")?.publishedContent;
  const heading = typeof hero?.heading === "string" ? hero.heading : branding.hero;
  const subheading = typeof hero?.subheading === "string" ? hero.subheading : branding.subheading;
  const createText = typeof hero?.ctaButtonText === "string" ? hero.ctaButtonText : branding.create;
  const createLink = typeof hero?.ctaButtonLink === "string" ? hero.ctaButtonLink : appLinks.signUp;
  return (
    <section aria-labelledby="hero-title" className="relative overflow-hidden pt-[calc(var(--nav-height)+3rem)] pb-16 sm:pb-24 lg:pt-[calc(var(--nav-height)+4.5rem)]">
      <div aria-hidden className="bg-aurora absolute inset-0 -z-10" />
      <div aria-hidden className="bg-dot-grid mask-fade-b absolute inset-x-0 top-0 -z-10 h-[620px] opacity-60" />

      <div className="container-site grid grid-cols-1 items-center gap-9 sm:gap-14 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-10">
        <div className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <Reveal>
            <a href="#products" className="group inline-flex">
              <Kicker className="transition-colors group-hover:border-primary/35">
                {branding.platform}
                <ArrowRight aria-hidden className="size-3 transition-transform group-hover:translate-x-0.5" />
              </Kicker>
            </a>
          </Reveal>

          <Reveal preset="rise">
            <h1
              id="hero-title"
              className="mt-6 text-balance text-[clamp(1.875rem,9vw,2.6rem)] font-extrabold leading-[1.04] tracking-[-0.04em] text-foreground sm:text-6xl lg:text-[clamp(3rem,5vw,4.1rem)]"
            >
              {heading}
            </h1>
          </Reveal>

          <Reveal preset="rise">
            <p className="mt-6 max-w-xl text-pretty text-base leading-relaxed text-muted-foreground sm:text-lg">
              {subheading}
            </p>
          </Reveal>

          <Reveal delay={0.18} className="mt-9 flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <Button asChild size="lg" rightIcon={<ArrowRight />}>
              <Link href={createLink}>{createText}</Link>
            </Button>
            <Button asChild size="lg" variant="outline" leftIcon={<PlayCircle className="text-primary" />}>
              <Link href={routes.voice.library}>{branding.explore}</Link>
            </Button>
          </Reveal>

          <Reveal delay={0.24}>
            <p className="mt-5 flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-sm text-muted-foreground lg:justify-start">
              <ShieldCheck aria-hidden className="size-4 shrink-0 text-success" />
              <span>2-day free trial · No credit card · SOC 2 Type II</span>
            </p>
          </Reveal>

          <Reveal delay={0.3} className="mt-12 w-full">
            <dl className="grid grid-cols-1 divide-y divide-primary/10 rounded-2xl border border-primary/10 bg-white/60 py-2 backdrop-blur min-[360px]:grid-cols-3 min-[360px]:divide-x min-[360px]:divide-y-0 min-[360px]:py-4">
              {heroStats.map((s) => (
                <div key={s.label} className="flex min-w-0 flex-col-reverse items-center gap-1 px-2 py-2.5 text-center min-[360px]:py-0">
                  <dt className="text-[11px] leading-tight text-muted-foreground sm:text-xs">{s.label}</dt>
                  <dd className="text-lg font-extrabold tracking-tight text-foreground sm:text-2xl"><CountUp value={s.value} /></dd>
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
