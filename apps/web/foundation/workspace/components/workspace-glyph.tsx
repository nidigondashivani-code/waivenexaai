import { cn } from "@wavenexa/ui-components";
import type { Workspace } from "../types";

const SIZES = { sm: "size-9 text-sm rounded-lg", md: "size-11 text-base rounded-xl", lg: "size-12 text-lg rounded-xl" } as const;

/** Workspace colour tile with its icon (emoji / short label) or initials. */
export function WorkspaceGlyph({ workspace, size = "md", className }: { workspace: Pick<Workspace, "name" | "color" | "icon">; size?: keyof typeof SIZES; className?: string }) {
  const initials = workspace.name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? "")
    .join("");
  return (
    <span
      aria-hidden
      className={cn("grid shrink-0 place-items-center font-bold text-white shadow-sm", SIZES[size], className)}
      style={{ background: `linear-gradient(135deg, ${workspace.color}, color-mix(in srgb, ${workspace.color} 70%, #000))` }}
    >
      {workspace.icon || initials}
    </span>
  );
}
