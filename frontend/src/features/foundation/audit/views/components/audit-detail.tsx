import { Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { History } from "lucide-react";
import { CodeValue, ErrorState, KeyValue, TimeAgo, formatDateTime } from "@/shared";
import { ActorCell } from "@/features/foundation/activity/views/components/actor-cell";
import { useAuditEntry } from "@/features/foundation/audit/services/api";
import { AuditActionBadge, humanModule } from "./audit-action";
import { JsonDiff } from "./json-diff";

/** Detail drawer: the change's context (who, when, where, request) and a side-by-side diff. */
export function AuditDetailSheet({ id, onClose, onShowHistory }: { id: string | null; onClose: () => void; onShowHistory: (entityId: string) => void }) {
  const { data, isLoading, error, refetch } = useAuditEntry(id);
  return (
    <Sheet open={!!id} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-3xl">
        <SheetHeader className="border-b border-border">
          <SheetTitle className="flex flex-wrap items-center gap-2">
            {data ? (
              <>
                {data.entityType} <AuditActionBadge action={data.action} />
              </>
            ) : (
              "Audit record"
            )}
          </SheetTitle>
          <SheetDescription>{data ? `${humanModule(data.module)} · ${formatDateTime(data.createdAt)}` : "Loading…"}</SheetDescription>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3">
              <Skeleton className="h-28" />
              <Skeleton className="h-56" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <>
              <KeyValue
                items={[
                  { label: "Changed by", value: <ActorCell actor={data.actor} /> },
                  { label: "When", value: <span>{formatDateTime(data.createdAt)} · <TimeAgo value={data.createdAt} className="text-muted-foreground" /></span> },
                  { label: "Module", value: humanModule(data.module) },
                  { label: "Record", value: <CodeValue value={data.entityId} /> },
                  { label: "IP address", value: data.ip ? <span className="font-mono text-xs">{data.ip}</span> : "—" },
                  { label: "Browser", value: data.browser ?? "—" },
                  { label: "Request ID", value: data.requestId ? <CodeValue value={data.requestId} /> : "—" },
                ]}
              />
              <section aria-labelledby="audit-diff" className="grid gap-2">
                <div className="flex items-center justify-between gap-2">
                  <h3 id="audit-diff" className="text-sm font-semibold">
                    {data.action === "CREATE" ? "Initial values" : data.action === "DELETE" ? "Values at deletion" : "Changes"}
                  </h3>
                  <Button variant="ghost" size="sm" leftIcon={<History />} onClick={() => onShowHistory(data.entityId)}>
                    Record history
                  </Button>
                </div>
                <JsonDiff oldValue={data.oldValue} newValue={data.newValue} changedFields={data.changedFields} />
                <p className="text-2xs text-muted-foreground">Passwords, tokens and other secrets are redacted when the change is recorded.</p>
              </section>
            </>
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
