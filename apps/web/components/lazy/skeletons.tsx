import { cn, Skeleton } from "@wavenexa/ui-components";

/**
 * Suspense / route-loading fallbacks. Each one mirrors the layout it stands in for, so content
 * swaps in without the page jumping. All are server-safe (no hooks) and announce themselves once.
 */

function Busy({ label, className, children }: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <div role="status" aria-live="polite" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** A dashboard page: header, a row of stat widgets and a content card. */
export function PageSkeleton({ label = "Loading page", stats = 4 }: { label?: string; stats?: number }) {
  return (
    <Busy label={label} className="grid gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-3">
          <Skeleton className="h-5 w-28 rounded-full" />
          <Skeleton className="h-9 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <Skeleton className="h-10 w-36 rounded-xl" />
      </div>
      {stats > 0 && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: stats }, (_, i) => (
            <Skeleton key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      )}
      <div className="grid gap-3 rounded-2xl border border-border bg-card p-5">
        <Skeleton className="h-10 w-full rounded-xl" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    </Busy>
  );
}

/** The card inside the auth shell: heading, a few fields and a submit button. */
export function AuthFormSkeleton({ fields = 2, label = "Loading" }: { fields?: number; label?: string }) {
  return (
    <Busy label={label} className="grid gap-5">
      <div className="grid gap-3">
        <Skeleton className="h-6 w-24 rounded-full" />
        <Skeleton className="h-9 w-3/4" />
        <Skeleton className="h-4 w-full" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Skeleton className="h-11 rounded-xl" />
        <Skeleton className="h-11 rounded-xl" />
      </div>
      {Array.from({ length: fields }, (_, i) => (
        <div key={i} className="grid gap-2">
          <Skeleton className="h-4 w-20" />
          <Skeleton className="h-11 rounded-xl" />
        </div>
      ))}
      <Skeleton className="h-11 rounded-xl" />
    </Busy>
  );
}

/** A marketing section placeholder of a fixed height. */
export function SectionSkeleton({ className, label = "Loading section" }: { className?: string; label?: string }) {
  return (
    <Busy label={label} className={cn("mx-auto w-full max-w-7xl px-5 py-20 sm:px-8", className)}>
      <div className="grid justify-items-center gap-4">
        <Skeleton className="h-6 w-32 rounded-full" />
        <Skeleton className="h-10 w-2/3 max-w-xl" />
        <Skeleton className="h-4 w-1/2 max-w-md" />
      </div>
      <div className="mt-12 grid gap-5 md:grid-cols-3">
        {Array.from({ length: 3 }, (_, i) => (
          <Skeleton key={i} className="h-72 rounded-3xl" />
        ))}
      </div>
    </Busy>
  );
}

/** A chart card body. */
export function ChartSkeleton({ className, label = "Loading chart" }: { className?: string; label?: string }) {
  return (
    <Busy label={label} className={cn("flex h-64 items-end gap-2 px-2 pb-2", className)}>
      {[40, 65, 50, 80, 60, 90, 70, 55, 85, 75, 95, 68].map((h, i) => (
        <Skeleton key={i} className="flex-1 rounded-t-md rounded-b-none" style={{ height: `${h}%` }} />
      ))}
    </Busy>
  );
}

/** Body of a sheet, dialog or tab panel that is still downloading. */
export function PanelSkeleton({ className, rows = 5, label = "Loading" }: { className?: string; rows?: number; label?: string }) {
  return (
    <Busy label={label} className={cn("grid gap-3 p-1", className)}>
      <Skeleton className="h-6 w-1/2" />
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className="h-10 w-full rounded-xl" />
      ))}
    </Busy>
  );
}

/** A decorative block (marketing visual) of the given size: no text for screen readers. */
export function BlockSkeleton({ className }: { className?: string }) {
  return <Skeleton className={cn("rounded-3xl", className)} />;
}
