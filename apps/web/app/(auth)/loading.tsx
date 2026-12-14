import { AuthFormSkeleton } from "@/components/lazy";

/** Route-level Suspense fallback inside the auth card (sign in, register, password reset…). */
export default function Loading() {
  return <AuthFormSkeleton />;
}
