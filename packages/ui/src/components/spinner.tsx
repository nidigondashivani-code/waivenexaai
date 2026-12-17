import * as React from "react";
import { cn } from "../lib/utils";

export interface SpinnerProps extends React.SVGProps<SVGSVGElement> {
  size?: "xs" | "sm" | "md" | "lg";
}

const sizes = { xs: "size-3", sm: "size-4", md: "size-5", lg: "size-8" } as const;

export function Spinner({ size = "sm", className, ...props }: SpinnerProps) {
  return (
    <svg viewBox="0 0 24 24" fill="none" role="status" aria-label="Loading" className={cn("animate-spin", sizes[size], className)} {...props}>
      <circle cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="3" className="opacity-20" />
      <path d="M22 12a10 10 0 0 0-10-10" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
