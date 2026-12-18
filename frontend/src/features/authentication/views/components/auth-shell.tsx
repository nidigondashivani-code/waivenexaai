import type * as React from "react";
import { Eyebrow, IconTile } from "@wavenexa/ui";

/** Title + description at the top of every auth card, with an optional icon and kicker. */
export function AuthHeading({
  icon,
  kicker,
  title,
  highlight,
  description,
}: {
  icon?: React.ReactNode;
  kicker?: string;
  title: string;
  /** Second half of the title. */
  highlight?: string;
  description?: React.ReactNode;
}) {
  return (
    <div className="mb-6">
      {kicker && (
        <div className="mb-4 flex items-center gap-2.5">
          {icon && <IconTile size="xs">{icon}</IconTile>}
          <Eyebrow dot={false}>{kicker}</Eyebrow>
        </div>
      )}
      <h1 className="text-2xl font-bold tracking-tight">
        {title}
        {highlight && ` ${highlight}`}
      </h1>
      {description && <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>}
    </div>
  );
}
