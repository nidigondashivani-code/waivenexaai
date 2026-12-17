import * as React from "react";

export interface DynamicLoadingProps {
  error?: Error | null;
  isLoading?: boolean;
  pastDelay?: boolean;
}

export interface DynamicOptions {
  /** Shown while the component's code downloads. */
  loading?: (props: DynamicLoadingProps) => React.ReactNode;
  /** Accepted for compatibility and ignored: there is no server rendering, everything renders in the browser. */
  ssr?: boolean;
}

type Loaded<P> = React.ComponentType<P> | { default: React.ComponentType<P> };

/**
 * A component whose code is split into its own chunk and downloaded on first render (the app's
 * replacement for `next/dynamic`). Built on React.lazy; each instance has its own Suspense boundary,
 * so it never suspends the surrounding page. A failed download is thrown to the nearest error boundary.
 */
export function dynamic<P = object>(loader: () => Promise<Loaded<P>>, options: DynamicOptions = {}): React.ComponentType<P> {
  const Lazy = React.lazy(async () => {
    const mod = await loader();
    const component = typeof mod === "object" && mod !== null && "default" in mod ? mod.default : (mod as React.ComponentType<P>);
    return { default: component };
  });
  const Loading = options.loading;

  function DynamicComponent(props: P) {
    const fallback = Loading ? <Loading error={null} isLoading pastDelay /> : null;
    return <React.Suspense fallback={fallback}>{React.createElement(Lazy as unknown as React.ComponentType<object>, props as object)}</React.Suspense>;
  }
  return DynamicComponent;
}

export default dynamic;
