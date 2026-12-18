import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { CodeValue, ErrorState, KeyValue, TimeAgo, formatDateTime } from "@/shared";
import { useActivityEntry } from "@/features/foundation/activity/services/api";
import { ActorCell, actorName } from "./actor-cell";
import { CategoryBadge } from "./category";

/** Detail drawer: who, what, when, from where, plus the event's recorded data. */
export function ActivityDetailSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data, isLoading, error, refetch } = useActivityEntry(id);
  const metadata = data?.metadata ? Object.entries(data.metadata).filter(([k]) => k !== "__target") : [];
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <SheetTitle>{data ? `${actorName(data.actor)} ${data.description}` : "Activity"}</SheetTitle>
          <SheetDescription>{data ? formatDateTime(data.createdAt) : "Loading…"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-24" />
              <Skeleton className="h-32" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              <KeyValue
                items={[
                  { label: "Actor", value: <ActorCell actor={data.actor} /> },
                  { label: "Category", value: <CategoryBadge category={data.category} /> },
                  { label: "Action", value: <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs">{data.action}</code> },
                  { label: "When", value: <TimeAgo value={data.createdAt} /> },
                  ...(data.target ? [{ label: `Target (${data.target.type})`, value: <CodeValue value={data.target.id} /> }] : []),
                  { label: "IP address", value: data.ip ? <span className="font-mono text-xs">{data.ip}</span> : "—" },
                  { label: "Browser", value: data.browser ?? "—" },
                  { label: "Scope", value: data.scope === "account" ? "Account (not tied to one organization)" : "Organization" },
                ]}
              />
              {data.userAgent && (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">User agent</h3>
                  <p className="break-all rounded-lg bg-muted/60 p-3 font-mono text-2xs text-muted-foreground">{data.userAgent}</p>
                </section>
              )}
              {metadata.length > 0 && (
                <section className="grid gap-2">
                  <h3 className="text-sm font-semibold">Details</h3>
                  <dl className="grid gap-x-4 gap-y-2 rounded-xl border border-border p-3 text-sm sm:grid-cols-[9rem_1fr]">
                    {metadata.map(([k, v]) => (
                      <div key={k} className="contents">
                        <dt className="font-mono text-xs text-muted-foreground">{k}</dt>
                        <dd className="min-w-0 break-words font-mono text-xs">{typeof v === "object" ? JSON.stringify(v) : String(v)}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              )}
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
