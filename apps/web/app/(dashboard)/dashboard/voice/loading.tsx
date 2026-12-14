import { PageSkeleton } from "@/components/lazy";

/** Route-level Suspense fallback for Voice Platform screens. */
export default function Loading() {
  return <PageSkeleton label="Loading Voice Platform" />;
}
