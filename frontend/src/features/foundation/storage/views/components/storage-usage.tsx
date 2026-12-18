import { Badge, Card, Progress, Skeleton, cn } from "@wavenexa/ui";
import { Archive, BookOpen, FileDown, FileText, Image as ImageIcon, Mic, Video } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { ErrorState, formatBytes, formatNumber, humanize } from "@/shared";
import { useStorageUsage } from "@/features/foundation/storage/services/api";
import { STORAGE_CATEGORY_LABELS, type StorageCategory } from "@/features/foundation/storage/models/types";

export const CATEGORY_STYLE: Record<StorageCategory, { icon: LucideIcon; bar: string; tile: string }> = {
  DOCUMENT: { icon: FileText, bar: "bg-primary", tile: "bg-primary-soft text-primary" },
  IMAGE: { icon: ImageIcon, bar: "bg-success", tile: "bg-success/12 text-success-700" },
  VOICE: { icon: Mic, bar: "bg-info", tile: "bg-info/12 text-info-700" },
  VIDEO: { icon: Video, bar: "bg-warning", tile: "bg-warning/15 text-warning-700" },
  KNOWLEDGE: { icon: BookOpen, bar: "bg-violet-500", tile: "bg-violet-500/12 text-violet-700" },
  EXPORT: { icon: FileDown, bar: "bg-ink-500", tile: "bg-muted text-foreground" },
  OTHER: { icon: Archive, bar: "bg-ink-300", tile: "bg-muted text-muted-foreground" },
};

/** Quota meter plus per-category usage bars. */
export function StorageUsageOverview() {
  const { data, isLoading, error, refetch } = useStorageUsage();

  if (isLoading)
    return (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]" aria-busy="true" aria-label="Loading storage usage">
        <Card>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-3 w-full" />
          <Skeleton className="h-4 w-56" />
        </Card>
        <Card>
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-8 w-full" />
          ))}
        </Card>
      </div>
    );
  if (error || !data) return <ErrorState error={error} onRetry={() => refetch()} />;

  const pct = data.quotaBytes > 0 ? (data.usedBytes / data.quotaBytes) * 100 : 0;
  const tone = pct >= 95 ? "bg-destructive" : pct >= 80 ? "bg-warning" : "bg-primary";
  const free = Math.max(0, data.quotaBytes - data.usedBytes);

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="gap-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Storage used</h2>
          <Badge variant="soft" size="sm">
            {humanize(data.planKey)} plan
          </Badge>
        </div>
        <div>
          <p className="text-3xl font-extrabold tracking-tight tabular-nums">
            {formatBytes(data.usedBytes)}
            <span className="text-base font-semibold text-muted-foreground"> of {formatBytes(data.quotaBytes)}</span>
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {pct < 0.1 && data.usedBytes > 0 ? "<0.1" : pct.toFixed(pct >= 10 ? 0 : 1)}% used · {formatBytes(free)} free
          </p>
        </div>
        <Progress value={pct} indicatorClassName={tone} aria-label={`Storage used: ${Math.round(pct)}% of quota`} className="h-3" />
        {pct >= 80 && (
          <p className={cn("text-xs font-semibold", pct >= 95 ? "text-destructive" : "text-warning-700")}>
            {pct >= 100 ? "Your storage is full. Delete files or upgrade your plan to upload more." : "You're running low on storage."}
          </p>
        )}
        <dl className="grid grid-cols-2 gap-3 border-t border-border pt-4 text-sm">
          <div>
            <dt className="text-xs text-muted-foreground">Files</dt>
            <dd className="font-semibold tabular-nums">{formatNumber(data.fileCount)}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Max upload size</dt>
            <dd className="font-semibold tabular-nums">{formatBytes(data.maxUploadBytes)}</dd>
          </div>
        </dl>
      </Card>

      <Card className="gap-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">By category</h2>
        <ul className="grid gap-3">
          {data.categories.map((c) => {
            const s = CATEGORY_STYLE[c.category] ?? CATEGORY_STYLE.OTHER;
            const share = data.usedBytes > 0 ? (c.bytes / data.usedBytes) * 100 : 0;
            const label = STORAGE_CATEGORY_LABELS[c.category] ?? humanize(c.category);
            return (
              <li key={c.category} className="flex items-center gap-3">
                <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg", s.tile)}>
                  <s.icon className="size-4" aria-hidden />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="truncate font-medium">{label}</span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      {formatBytes(c.bytes)} · {formatNumber(c.count)} {c.count === 1 ? "file" : "files"}
                    </span>
                  </div>
                  <Progress value={share} indicatorClassName={s.bar} className="mt-1.5 h-1.5" aria-label={`${label}: ${Math.round(share)}% of used storage`} />
                </div>
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
