import { reportFailure } from "@/services/api/recovery";
import * as React from "react";
import { Button, Skeleton, toast } from "@wavenexa/ui";
import type { AreaChart as AreaChartType, BarChart as BarChartType } from "@wavenexa/ui/charts";
import { RefreshCw } from "lucide-react";
import { isChunkLoadError } from "@/shared/services/utils/chunk-error";

/**
 * Code that is downloaded when it is first needed. Use these instead of a bare `React.lazy`: they
 * add the loading placeholder and handle a failed download (offline, or a new version was deployed).
 */

/** Keep failed downloads and render errors inside the affected section. */
class LoadBoundary extends React.Component<{ retry: () => void; overlay?: boolean; children: React.ReactNode }, { error: unknown }> {
  override state: { error: unknown } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  override componentDidCatch(error: unknown) {
    reportFailure(error, "render");
    if (this.props.overlay) {
      toast.error("Couldn't open this", {
        id: "chunk-load",
        description: "Check your connection and try again.",
        action: { label: "Try Again", onClick: this.props.retry },
      });
    }
  }

  override render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.overlay) return null;
    return (
      <div role="alert" className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">
        <p>{isChunkLoadError(error) ? "Section download interrupted. Check your connection." : "This section couldn't be displayed."}</p>
        <Button variant="outline" size="sm" leftIcon={<RefreshCw />} onClick={this.props.retry}>
          Try Again
        </Button>
      </div>
    );
  }
}

type Loader<P> = () => Promise<React.ComponentType<P>>;

function lazyComponent<P extends object>(load: Loader<P>) {
  return React.lazy(() => load().then((component) => ({ default: component }))) as unknown as React.ComponentType<P>;
}

/** Part of a page (usually a tab) with a skeleton while its code downloads. */
export function lazySection<P extends object>(load: Loader<P>) {
  const initial = lazyComponent(load);
  return function LazySection(props: P) {
    const [attempt, retry] = React.useReducer(n => n + 1, 0);
    const Component = React.useMemo(() => attempt ? lazyComponent(load) : initial, [attempt]);
    return (
      <LoadBoundary key={attempt} retry={retry}>
        <React.Suspense
          fallback={
            <div className="grid gap-4" aria-busy="true">
              <Skeleton className="h-10 w-full max-w-sm" />
              <Skeleton className="h-64 w-full rounded-2xl" />
            </div>
          }
        >
          <Component {...props} />
        </React.Suspense>
      </LoadBoundary>
    );
  };
}

/** Dialog, drawer or sheet whose code downloads the first time it opens. It then stays mounted so closing still animates. */
export function lazyOverlay<P extends object>(load: Loader<P>, isOpen: (props: P) => boolean) {
  const initial = lazyComponent(load);
  return function LazyOverlay(props: P) {
    const [attempt, retry] = React.useReducer(n => n + 1, 0);
    const Component = React.useMemo(() => attempt ? lazyComponent(load) : initial, [attempt]);
    const open = isOpen(props);
    const [opened, setOpened] = React.useState(open);
    if (open && !opened) setOpened(true);
    if (!opened) return null;
    return (
      <LoadBoundary key={attempt} retry={retry} overlay>
        <React.Suspense fallback={null}>
          <Component {...props} />
        </React.Suspense>
      </LoadBoundary>
    );
  };
}

/** Recharts is the largest library in the app, so a chart's code loads only when a chart is on screen. */
function lazyChart<P extends { className?: string }>(load: Loader<P>) {
  const initial = lazyComponent(load);
  return function LazyChart(props: P) {
    const [attempt, retry] = React.useReducer(n => n + 1, 0);
    const Component = React.useMemo(() => attempt ? lazyComponent(load) : initial, [attempt]);
    const ref = React.useRef<HTMLDivElement>(null);
    const [nearViewport, setNearViewport] = React.useState(false);

    React.useEffect(() => {
      const element = ref.current;
      if (!element) return;
      if (!("IntersectionObserver" in window)) {
        setNearViewport(true);
        return;
      }

      const observer = new IntersectionObserver(
        ([entry]) => {
          if (!entry?.isIntersecting) return;
          setNearViewport(true);
          observer.disconnect();
        },
        { rootMargin: "320px" },
      );
      observer.observe(element);
      return () => observer.disconnect();
    }, []);

    return (
      <div ref={ref} className="min-w-0" aria-busy={!nearViewport || undefined}>
        {nearViewport ? (
          <LoadBoundary key={attempt} retry={retry}>
            <React.Suspense fallback={<Skeleton className={props.className} />}>
              <Component {...props} />
            </React.Suspense>
          </LoadBoundary>
        ) : (
          <Skeleton className={props.className} />
        )}
      </div>
    );
  };
}

export const AreaChart = lazyChart<React.ComponentProps<typeof AreaChartType>>(() => import("@wavenexa/ui/charts").then((m) => m.AreaChart));
export const BarChart = lazyChart<React.ComponentProps<typeof BarChartType>>(() => import("@wavenexa/ui/charts").then((m) => m.BarChart));
