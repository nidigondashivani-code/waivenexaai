import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "../lib/utils";

export const cardVariants = cva("flex min-w-0 flex-col [overflow-wrap:anywhere] rounded-2xl text-card-foreground", {
  variants: {
    variant: {
      default: "border border-border bg-card shadow-sm",
      elevated: "border border-border/60 bg-card shadow-lg",
      outline: "border border-border bg-transparent",
      ghost: "bg-muted/60",
      glass: "glass border border-white/60 shadow-xl dark:border-white/5",
    },
    interactive: {
      true: "cursor-pointer transition-[transform,box-shadow,border-color] duration-200 ease-(--ease-standard) hover:-translate-y-0.5 hover:border-primary/30 hover:shadow-lg",
    },
    padding: { none: "", sm: "gap-3 p-4", md: "gap-5 p-6 max-sm:p-4", lg: "gap-6 p-8 max-sm:p-4" },
  },
  defaultVariants: { variant: "default", padding: "md" },
});

export interface CardProps extends React.HTMLAttributes<HTMLDivElement>, VariantProps<typeof cardVariants> {}

export const Card = React.forwardRef<HTMLDivElement, CardProps>(({ className, variant, interactive, padding, ...props }, ref) => (
  <div ref={ref} className={cn(cardVariants({ variant, interactive, padding }), className)} {...props} />
));
Card.displayName = "Card";

export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn("grid min-w-0 grid-cols-1 auto-rows-min grid-rows-[auto_auto] items-start gap-1 sm:has-[[data-slot=card-action]]:grid-cols-[minmax(0,1fr)_auto]", className)}
      {...props}
    />
  );
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h3 className={cn("text-base font-bold leading-tight tracking-tight", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function CardAction({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div data-slot="card-action" className={cn("min-w-0 max-w-full self-start sm:col-start-2 sm:row-span-2 sm:row-start-1 sm:justify-self-end", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn(className)} {...props} />;
}
export function CardFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex min-w-0 flex-wrap items-center gap-2", className)} {...props} />;
}
