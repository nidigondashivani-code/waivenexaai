import * as React from "react";
import { Button, Card, SimpleTooltip, Skeleton, Switch, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@wavenexa/ui";
import { Info, RotateCcw, Save } from "lucide-react";
import { ErrorState, SectionCard } from "@/shared";
import { useNotificationMutations, useNotificationPreferences } from "@/features/notifications/services/api";
import type { NotificationChannel, NotificationPreferences } from "@/features/notifications/models/types";

type Matrix = Record<string, Record<NotificationChannel, boolean>>;

const toMatrix = (p: NotificationPreferences): Matrix => Object.fromEntries(p.categories.map((c) => [c.key, { ...c.channels }]));

/** Categories × channels matrix. Unavailable channels are disabled and explain why. */
export function NotificationPreferencesPanel() {
  const { data, isLoading, error, refetch } = useNotificationPreferences();
  const { updatePreferences } = useNotificationMutations();
  const [draft, setDraft] = React.useState<Matrix | null>(null);

  const server = React.useMemo(() => (data ? toMatrix(data) : null), [data]);
  const matrix = draft ?? server;
  const dirty = !!draft && !!server && JSON.stringify(draft) !== JSON.stringify(server);

  if (isLoading)
    return (
      <Card aria-busy="true" aria-label="Loading preferences">
        <Skeleton className="h-5 w-56" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </Card>
    );
  if (error || !data || !matrix) return <ErrorState error={error} onRetry={() => refetch()} />;

  const available = data.channels.filter((c) => c.available);
  const toggle = (category: string, channel: NotificationChannel, value: boolean) =>
    setDraft({ ...matrix, [category]: { ...matrix[category]!, [channel]: value } });

  const save = () =>
    updatePreferences.mutate(
      {
        categories: data.categories.map((c) => ({
          key: c.key,
          channels: Object.fromEntries(available.map((ch) => [ch.key, matrix[c.key]?.[ch.key] ?? false])),
        })),
      },
      { onSuccess: () => setDraft(null) },
    );

  return (
    <SectionCard
      title="Delivery preferences"
      description="Choose how you hear about each kind of activity in this organization. Changes apply only to you."
      footer={
        <>
          <span className="mr-auto text-xs text-muted-foreground" aria-live="polite">
            {dirty ? "You have unsaved changes" : "All changes saved"}
          </span>
          <Button variant="ghost" size="sm" leftIcon={<RotateCcw />} disabled={!dirty || updatePreferences.isPending} onClick={() => setDraft(null)}>
            Discard
          </Button>
          <Button size="sm" leftIcon={<Save />} disabled={!dirty} loading={updatePreferences.isPending} onClick={save}>
            Save preferences
          </Button>
        </>
      }
    >
      <div className="-mx-6 overflow-x-auto scrollbar-thin">
        <Table aria-label="Notification preferences">
          <TableHeader>
            <TableRow>
              <TableHead className="min-w-56 pl-6">Category</TableHead>
              {data.channels.map((ch) => (
                <TableHead key={ch.key} className="min-w-24 text-center">
                  <span className="inline-flex items-center gap-1">
                    {ch.name}
                    {!ch.available && (
                      <SimpleTooltip content={ch.reason ?? "Not available"}>
                        <button type="button" className="rounded text-muted-foreground focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30" aria-label={`${ch.name} unavailable: ${ch.reason ?? "not available"}`}>
                          <Info className="size-3.5" aria-hidden />
                        </button>
                      </SimpleTooltip>
                    )}
                  </span>
                  {!ch.available && <span className="block text-2xs font-normal normal-case text-muted-foreground">Unavailable</span>}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.categories.map((c) => (
              <TableRow key={c.key}>
                <TableCell className="pl-6">
                  <p className="font-semibold">{c.name}</p>
                  <p className="text-xs text-muted-foreground">{c.description}</p>
                </TableCell>
                {data.channels.map((ch) => (
                  <TableCell key={ch.key} className="text-center">
                    <Switch
                      size="sm"
                      checked={ch.available ? !!matrix[c.key]?.[ch.key] : false}
                      disabled={!ch.available || updatePreferences.isPending}
                      onCheckedChange={(v) => toggle(c.key, ch.key, v)}
                      aria-label={`${c.name} via ${ch.name}${ch.available ? "" : " (unavailable)"}`}
                    />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      {data.channels.some((c) => !c.available) && (
        <ul className="grid gap-1 text-xs text-muted-foreground">
          {data.channels
            .filter((c) => !c.available)
            .map((c) => (
              <li key={c.key}>
                <span className="font-semibold text-foreground">{c.name}:</span> {c.reason ?? "Not available for this organization."}
              </li>
            ))}
        </ul>
      )}
    </SectionCard>
  );
}
