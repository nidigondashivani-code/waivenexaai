import { Link } from "@/shared/controllers/router";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@wavenexa/ui";
import { featurePath, type PlatformModule } from "@/config/modules";
import { SiteIcon } from "@/shared/views/icons";

/** Card linking to a product's feature page. Used by the overview page and "related products". */
export function ModuleCard({
  mod,
  description,
  headingLevel: Heading = "h3",
  className,
}: {
  mod: PlatformModule;
  description?: string;
  headingLevel?: "h2" | "h3";
  className?: string;
}) {
  return (
    <Link
      href={featurePath(mod)}
      className={cn(
        "group relative flex h-full flex-col overflow-hidden rounded-2xl border border-primary/10 bg-white p-6",
        "transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl",
        "focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 motion-reduce:hover:translate-y-0",
        className,
      )}
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -bottom-8 -right-6 text-primary/[0.06] transition-transform duration-500 group-hover:-rotate-6 group-hover:scale-110 motion-reduce:transform-none"
      >
        <SiteIcon name={mod.icon} className="size-36" />
      </span>
      <span className="relative flex items-start justify-between">
        <span className="grid size-12 place-items-center rounded-2xl bg-brand-gradient text-white shadow-glow">
          <SiteIcon name={mod.icon} className="size-5" />
        </span>
        <ArrowUpRight
          aria-hidden
          className="size-5 text-muted-foreground transition-all duration-300 group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:transform-none"
        />
      </span>
      <Heading className="relative mt-7 text-xl font-bold tracking-tight text-foreground">{mod.name}</Heading>
      <span className="relative mt-1.5 block text-sm font-medium text-foreground/80">{mod.summary}</span>
      {description && <span className="relative mt-3 block text-sm leading-relaxed text-muted-foreground">{description}</span>}
    </Link>
  );
}
