import * as React from "react";
import { Avatar, Card, Skeleton, cn } from "@wavenexa/ui";
import { Globe } from "lucide-react";
import { TimeAgo, formatDate } from "@/shared";
import type { ActivityEntry } from "@/features/foundation/activity/models/types";
import { actorName } from "./actor-cell";
import { CategoryBadge, CategoryIcon } from "./category";

function dayLabel(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return formatDate(d);
}

/** Vertical timeline grouped by day; each entry opens its detail. */
export function ActivityTimeline({
  items,
  loading,
  fetching,
  onOpen,
  empty,
  compact = false,
}: {
  items: ActivityEntry[] | undefined;
  loading?: boolean;
  fetching?: boolean;
  onOpen?: (entry: ActivityEntry) => void;
  empty?: React.ReactNode;
  /** Dashboard feed: no day headers, no badges */
  compact?: boolean;
}) {
  if (loading && !items) {
    return (
      <div className="grid gap-4" aria-busy="true" aria-label="Loading activity">
        {Array.from({ length: compact ? 5 : 8 }, (_, i) => (
          <div key={i} className="flex items-start gap-3">
            <Skeleton className="size-8 rounded-full" />
            <div className="grid flex-1 gap-1.5">
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-3 w-32" />
            </div>
          </div>
        ))}
      </div>
    );
  }
  if (!items?.length) return <>{empty}</>;

  const groups: { day: string; entries: ActivityEntry[] }[] = [];
  for (const e of items) {
    const day = compact ? "" : dayLabel(e.createdAt);
    const last = groups.at(-1);
    if (last && last.day === day) last.entries.push(e);
    else groups.push({ day, entries: [e] });
  }

  const body = (
    <div className={cn("grid gap-6", fetching && "opacity-70 transition-opacity")}>
      {groups.map((g, gi) => (
        <section key={`${g.day}-${gi}`} aria-label={g.day || "Recent activity"}>
          {g.day && <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{g.day}</h3>}
          <ol className="relative grid gap-1">
            <span aria-hidden className="absolute bottom-4 left-4 top-4 w-px bg-border" />
            {g.entries.map((e) => {
              const content = (
                <>
                  <CategoryIcon category={e.category} className="relative z-[1]" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm leading-snug">
                      <span className="font-semibold">{actorName(e.actor)}</span> <span className="text-foreground/90">{e.description}</span>
                    </span>
                    <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <TimeAgo value={e.createdAt} />
                      {!compact && <CategoryBadge category={e.category} />}
                      {!compact && e.ip && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Globe className="size-3" aria-hidden />
                          {e.ip}
                        </span>
                      )}
                      {!compact && e.browser && <span>{e.browser}</span>}
                    </span>
                  </span>
                  {e.actor.user && !compact && <Avatar name={e.actor.user.name} src={e.actor.user.avatarUrl ?? undefined} size="xs" className="hidden sm:inline-flex" />}
                </>
              );
              return (
                <li key={e.id}>
                  {onOpen ? (
                    <button
                      type="button"
                      onClick={() => onOpen(e)}
                      className="flex w-full items-start gap-3 rounded-xl p-1.5 text-left transition-colors hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                    >
                      {content}
                    </button>
                  ) : (
                    <div className="flex items-start gap-3 p-1.5">{content}</div>
                  )}
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
  return compact ? body : <Card>{body}</Card>;
}
