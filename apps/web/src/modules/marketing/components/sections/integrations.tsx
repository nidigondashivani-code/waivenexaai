import { ArrowRight, Plug } from "lucide-react";
import { Button, Stagger, StaggerItem } from "@wavenexa/ui-components";
import { GlassCard, Section, SectionHeading } from "@/modules/marketing/components/section";
import { integrationGroups } from "@/config/site";

/** Deterministic tint per integration so tiles feel varied without brand artwork. */
const tints = [
  "from-sky-brand-300 to-primary",
  "from-primary to-[#1d4596]",
  "from-[#60a5fa] to-[#2563eb]",
  "from-[#38bdf8] to-[#0369a1]",
  "from-[#818cf8] to-[#3b5bdb]",
];

function initials(name: string) {
  const parts = name.split(/\s+/);
  return (parts.length > 1 ? parts[0]![0]! + parts[1]![0]! : name.slice(0, 2)).toUpperCase();
}

export function Integrations() {
  return (
    <Section id="integrations">
      <SectionHeading
        id="integrations"
        kicker="Integrations"
        title="Plugs into the stack"
        highlight="you already run."
        lead="250+ native connectors, plus open APIs, webhooks and an MCP-compatible tool layer for everything else."
      />

      <Stagger inView className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {integrationGroups.map((group) => (
          <StaggerItem key={group.name}>
            <GlassCard className="h-full p-5">
              <h3 className="font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-primary">{group.name}</h3>
              <ul className="mt-4 grid grid-cols-1 gap-2">
                {group.items.map((item, i) => (
                  <li
                    key={item}
                    className="group flex items-center gap-3 rounded-xl border border-transparent px-2 py-1.5 transition-colors hover:border-primary/15 hover:bg-white"
                  >
                    <span
                      aria-hidden
                      className={`grid size-8 place-items-center rounded-lg bg-gradient-to-br text-[11px] font-bold text-white shadow-xs transition-transform duration-300 group-hover:scale-110 ${tints[(i + group.name.length) % tints.length]}`}
                    >
                      {initials(item)}
                    </span>
                    <span className="text-sm font-medium text-foreground">{item}</span>
                  </li>
                ))}
              </ul>
            </GlassCard>
          </StaggerItem>
        ))}
      </Stagger>

      <div className="mt-10 flex flex-col items-center justify-between gap-4 rounded-2xl border border-dashed border-primary/25 bg-primary-soft/30 px-6 py-5 sm:flex-row">
        <p className="flex items-center gap-3 text-sm text-foreground">
          <Plug aria-hidden className="size-5 text-primary" />
          <span>
            <strong className="font-semibold">Need something custom?</strong> Connect any REST or GraphQL API in minutes.
          </span>
        </p>
        <Button asChild variant="soft" size="sm" rightIcon={<ArrowRight />}>
          <a href="#">Browse the API docs</a>
        </Button>
      </div>
    </Section>
  );
}
