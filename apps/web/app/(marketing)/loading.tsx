import { SectionSkeleton } from "@/components/lazy";

/** Route-level Suspense fallback for marketing pages during client-side navigation. */
export default function Loading() {
  return <SectionSkeleton className="min-h-[70vh] pt-32" label="Loading page" />;
}
