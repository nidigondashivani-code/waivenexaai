import { cn } from "@wavenexa/ui";
import { Bot, KeyRound } from "lucide-react";
import { UserCell } from "@/shared";
import type { LogActor } from "@/features/foundation/activity/models/types";

/** Who did it: a member (avatar), an API key or the platform itself. */
export function ActorCell({ actor, className }: { actor: LogActor; className?: string }) {
  if (actor.user) return <UserCell user={actor.user} className={className} />;
  const apiKey = actor.type === "api_key";
  const Icon = apiKey ? KeyRound : Bot;
  return (
    <div className={cn("flex min-w-0 items-center gap-2.5", className)}>
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground">
        <Icon className="size-3.5" aria-hidden />
      </span>
      <div className="min-w-0">
        <div className="truncate text-sm font-semibold">{apiKey ? "API key" : actor.label && actor.label !== "System" ? actor.label : "System"}</div>
        <div className="truncate text-xs text-muted-foreground">{apiKey ? (actor.label ?? "Automation") : actor.type === "user" ? "Former member" : "Automated"}</div>
      </div>
    </div>
  );
}

/** Plain-text actor name for sentences ("Jane Doe created …"). */
export const actorName = (actor: LogActor) => actor.user?.name ?? (actor.type === "api_key" ? "An API key" : actor.label && actor.label !== "System" ? actor.label : "System");
