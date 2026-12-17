import { Reveal } from "@wavenexa/ui-components";
import type { FeaturePageContent } from "@/modules/marketing/constants/feature-pages";
import { integrationGroups } from "@/config/site";

/** Three headline outcomes plus the integrations this product works with. */
export function StatsStrip({ name, content }: { name: string; content: FeaturePageContent }) {
  const tools = integrationGroups.filter((g) => content.integrations.includes(g.name)).flatMap((g) => g.items);

  return (
    <section aria-label={`${name} at a glance`} className="relative pb-4">
      <div className="container-site">
        <Reveal inView>
          <dl className="grid divide-y divide-primary/10 rounded-2xl border border-primary/10 bg-white/70 backdrop-blur sm:grid-cols-3 sm:divide-x sm:divide-y-0">
            {content.stats.map((s) => (
              <div key={s.label} className="flex flex-col-reverse items-center gap-1 px-4 py-6 text-center">
                <dt className="text-sm leading-snug text-muted-foreground">{s.label}</dt>
                <dd className="text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
                  <span className="text-gradient">{s.value}</span>
                </dd>
              </div>
            ))}
          </dl>
        </Reveal>

        {tools.length > 0 && (
          <Reveal inView className="mt-8 flex flex-col items-center gap-3 text-center">
            <p className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-muted-foreground">Works with the tools you already run</p>
            <ul className="flex max-w-4xl flex-wrap justify-center gap-2">
              {tools.map((t) => (
                <li key={t} className="rounded-full border border-primary/10 bg-white px-3 py-1 text-[13px] font-medium text-foreground/80">
                  {t}
                </li>
              ))}
            </ul>
          </Reveal>
        )}
      </div>
    </section>
  );
}
