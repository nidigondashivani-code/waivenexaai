import { branding } from "@/config/branding";
import { ShieldCheck } from "lucide-react";
import { Reveal, Stagger, StaggerItem } from "@wavenexa/ui";
import { Kicker, Section } from "@/app/marketing/views/components/section";
import { SiteIcon } from "@/shared/views/icons";
import { complianceBadges, securityFeatures } from "@/config/site";

export function Security() {
  return (
    <Section id="security" className="overflow-hidden">
      <div className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#0b1b3f] via-[#10275c] to-[#1d4596] px-6 py-14 text-white sm:px-10 lg:px-14 lg:py-20">
        <div aria-hidden className="absolute -right-24 -top-24 size-96 rounded-full bg-sky-brand-400/25 blur-3xl" />
        <div aria-hidden className="absolute -bottom-32 left-10 size-80 rounded-full bg-primary/40 blur-3xl" />
        <div
          aria-hidden
          className="absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]"
        />

        <div className="relative grid gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <Reveal inView className="flex flex-col items-start">
            <Kicker className="border-white/20 bg-white/10 text-sky-brand-200 [&>span:first-child]:bg-sky-brand-300">Security & compliance</Kicker>
            <h2 id="security-title" className="mt-5 text-balance text-3xl font-extrabold tracking-[-0.03em] sm:text-4xl lg:text-5xl">
              Built for the most <span className="bg-gradient-to-r from-sky-brand-200 to-[#9dbcf6] bg-clip-text text-transparent">regulated industries.</span>
            </h2>
            <p className="mt-5 max-w-lg text-pretty text-base leading-relaxed text-white/70 sm:text-lg">
              Banks, insurers and healthcare providers run {branding.name} in production. Your data stays yours: encrypted, isolated,
              auditable and never used to train shared models.
            </p>
            <ul className="mt-8 flex flex-wrap gap-2.5" aria-label="Certifications and frameworks">
              {complianceBadges.map((b) => (
                <li key={b} className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-semibold backdrop-blur">
                  <ShieldCheck aria-hidden className="size-3.5 text-sky-brand-300" />
                  {b}
                </li>
              ))}
            </ul>
          </Reveal>

          <Stagger inView className="grid gap-4 sm:grid-cols-2">
            {securityFeatures.map((f) => (
              <StaggerItem
                key={f.title}
                className="rounded-2xl border border-white/12 bg-white/[0.06] p-5 backdrop-blur-md transition-colors duration-300 hover:border-white/25 hover:bg-white/[0.1]"
              >
                <span className="grid size-10 place-items-center rounded-xl bg-white/10 text-sky-brand-200">
                  <SiteIcon name={f.icon} className="size-5" />
                </span>
                <h3 className="mt-4 text-base font-bold">{f.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-white/65">{f.body}</p>
              </StaggerItem>
            ))}
          </Stagger>
        </div>
      </div>
    </Section>
  );
}
