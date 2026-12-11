import type { Metadata } from "next";
import { Badge, Card, EmptyState, IconTile, PageHeader, Stagger, StaggerItem } from "@wavenexa/ui-components";
import { moduleGuides } from "@/config/module-guides";
import { getModule, type ModuleId } from "@/config/modules";
import { SiteIcon } from "@/lib/icons";

export function moduleMetadata(id: ModuleId): Metadata {
  const mod = getModule(id);
  return { title: mod.name, description: mod.summary };
}

/**
 * Landing view for a dashboard module before it has data: what it does, the first three
 * setup steps and an empty state. Each module's route renders this until its own screens ship.
 */
export function ModuleHome({ id }: { id: ModuleId }) {
  const mod = getModule(id);
  const guide = moduleGuides[id];

  return (
    <>
      <PageHeader
        eyebrow={
          <span className="flex items-center gap-2.5">
            <IconTile size="xs">
              <SiteIcon name={mod.icon} />
            </IconTile>
            <Badge variant="soft" size="sm" dot>
              Rolling out
            </Badge>
          </span>
        }
        title={mod.name}
        description={guide.headline}
      />

      <section aria-labelledby={`${id}-setup`} className="grid gap-4">
        <h2 id={`${id}-setup`} className="text-sm font-semibold text-muted-foreground">
          Get started in three steps
        </h2>
        <Stagger className="grid gap-4 md:grid-cols-3">
          {guide.steps.map((step, i) => (
            <StaggerItem key={step.title}>
              <Card className="h-full gap-4">
                <div className="flex items-center justify-between">
                  <IconTile size="sm">
                    <SiteIcon name={step.icon} />
                  </IconTile>
                  <span className="font-mono text-2xs text-muted-foreground">Step {i + 1}</span>
                </div>
                <div>
                  <h3 className="font-bold">{step.title}</h3>
                  <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.body}</p>
                </div>
              </Card>
            </StaggerItem>
          ))}
        </Stagger>
      </section>

      <Card className="mt-6" padding="lg">
        <EmptyState
          icon={<SiteIcon name={guide.empty.icon} />}
          title={guide.empty.title}
          description={`${guide.empty.body} ${mod.name} is being rolled out to workspaces; you'll be able to complete these steps here as soon as it's enabled for yours.`}
        />
      </Card>
    </>
  );
}
