import type * as React from "react";
import { cn } from "@wavenexa/ui";

/** Glass card around every authentication form. */
export function AuthCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("auth-glass w-full rounded-3xl p-6 animate-in fade-in-0 duration-500 motion-safe:slide-in-from-bottom-4 sm:p-8 md:p-6 lg:p-8", className)}>
      {children}
    </div>
  );
}

/** Title and description at the top of the card. */
export function AuthCardHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-6">
      <h1 className="text-2xl font-bold">{title}</h1>
      <p className="mt-1.5 text-sm text-ink-600">{description}</p>
    </div>
  );
}
