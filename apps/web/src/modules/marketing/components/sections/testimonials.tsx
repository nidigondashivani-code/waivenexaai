import { Quote, Star } from "lucide-react";
import { Stagger, StaggerItem } from "@wavenexa/ui-components";
import { GlassCard, Section, SectionHeading } from "@/modules/marketing/components/section";
import { testimonials } from "@/config/site";

function initials(name: string) {
  return name
    .replace(/^Dr\.\s*/, "")
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("");
}

export function Testimonials() {
  return (
    <Section id="testimonials" className="bg-gradient-to-b from-white via-primary-soft/25 to-white">
      <SectionHeading
        id="testimonials"
        kicker="Customer stories"
        title="Teams that switched"
        highlight="never looked back."
        lead="Rated 4.8 out of 5 by customer experience, sales and operations leaders."
      />

      <Stagger inView className="mt-14 columns-1 gap-5 sm:columns-2 lg:columns-3 [&>*]:mb-5">
        {testimonials.map((t) => (
          <StaggerItem key={t.name} className="break-inside-avoid">
            <GlassCard interactive className="p-6">
              <figure>
                <div className="flex items-center justify-between">
                  <div className="flex gap-0.5 text-[#f5a524]" role="img" aria-label="5 out of 5 stars">
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} aria-hidden className="size-4 fill-current" />
                    ))}
                  </div>
                  <Quote aria-hidden className="size-6 text-primary/20" />
                </div>
                <blockquote className="mt-4 text-[15px] leading-relaxed text-foreground">“{t.quote}”</blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-primary/10 pt-5">
                  <span aria-hidden className="grid size-10 place-items-center rounded-full bg-brand-gradient text-sm font-bold text-white">
                    {initials(t.name)}
                  </span>
                  <span className="leading-tight">
                    <span className="block text-sm font-bold text-foreground">{t.name}</span>
                    <span className="block text-xs text-muted-foreground">
                      {t.role}, {t.company}
                    </span>
                  </span>
                </figcaption>
              </figure>
            </GlassCard>
          </StaggerItem>
        ))}
      </Stagger>
    </Section>
  );
}
