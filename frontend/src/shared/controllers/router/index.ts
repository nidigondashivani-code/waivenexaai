/**
 * The app's routing API. Components import navigation from here, never from react-router directly,
 * so the router stays an implementation detail of src/shared/controllers/router and routes/.
 */
export { Link, type LinkProps } from "./link";
export { useRouter, usePathname, useSearchParams, useParams, type AppRouter, type NavigateOptions } from "./navigation";
export { dynamic, type DynamicOptions, type DynamicLoadingProps } from "./dynamic";
export { prefetchRoute } from "./prefetch";
export type { Metadata, RouteMeta } from "./metadata";
