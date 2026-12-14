import { PageSkeleton } from "@/components/lazy";

/** Route-level Suspense fallback for every dashboard page while its code and data load. */
export default function Loading() {
  return <PageSkeleton />;
}
