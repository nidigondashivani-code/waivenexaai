import type * as React from "react";
import { cn } from "@wavenexa/ui";

/** Glass card around every authentication form. */
export function AuthCard({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("auth-glass w-full rounded-3xl p-5 sm:p-7", className)}>
      {children}
    </div>
  );
}

/** Title and description at the top of the card. */
export function AuthCardHeader({ title, description }: { title: string; description: string }) {
  return (
    <div className="mb-4">
      <h1 className="text-[1.375rem] leading-tight font-bold tracking-tight">{title}</h1>
      <p className="mt-1 text-sm text-ink-600">{description}</p>
    </div>
  );
}
