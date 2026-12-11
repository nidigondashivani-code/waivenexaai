import * as React from "react";
import { Slot as SlotPrimitive } from "radix-ui";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { cn } from "../lib/utils";

export function Breadcrumb(props: React.HTMLAttributes<HTMLElement>) {
  return <nav aria-label="breadcrumb" {...props} />;
}
export function BreadcrumbList({ className, ...props }: React.OlHTMLAttributes<HTMLOListElement>) {
  return <ol className={cn("flex flex-wrap items-center gap-1.5 break-words text-sm text-muted-foreground", className)} {...props} />;
}
export function BreadcrumbItem({ className, ...props }: React.LiHTMLAttributes<HTMLLIElement>) {
  return <li className={cn("inline-flex items-center gap-1.5", className)} {...props} />;
}
export function BreadcrumbLink({ asChild, className, ...props }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { asChild?: boolean }) {
  const Comp = asChild ? SlotPrimitive.Slot : "a";
  return <Comp className={cn("rounded-sm transition-colors hover:text-foreground [&_svg]:size-4", className)} {...props} />;
}
export function BreadcrumbPage({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return <span role="link" aria-disabled="true" aria-current="page" className={cn("font-semibold text-foreground", className)} {...props} />;
}
export function BreadcrumbSeparator({ children, className, ...props }: React.LiHTMLAttributes<HTMLLIElement>) {
  return (
    <li role="presentation" aria-hidden="true" className={cn("text-ink-300 dark:text-ink-600 [&>svg]:size-3.5", className)} {...props}>
      {children ?? <ChevronRight />}
    </li>
  );
}
export function BreadcrumbEllipsis({ className, ...props }: React.HTMLAttributes<HTMLSpanElement>) {
  return (
    <span role="presentation" aria-hidden="true" className={cn("flex size-6 items-center justify-center", className)} {...props}>
      <MoreHorizontal className="size-4" />
      <span className="sr-only">More</span>
    </span>
  );
}

export interface BreadcrumbTrailItem {
  label: React.ReactNode;
  href?: string;
  icon?: React.ReactNode;
}

/**
 * Data-driven breadcrumb. Pass `renderLink` to use your router's link component.
 * Middle items collapse into an ellipsis beyond `maxItems`.
 */
export function BreadcrumbTrail({
  items,
  maxItems = 4,
  renderLink,
  className,
}: {
  items: BreadcrumbTrailItem[];
  maxItems?: number;
  renderLink?: (item: BreadcrumbTrailItem, children: React.ReactNode) => React.ReactElement;
  className?: string;
}) {
  const collapsed = items.length > maxItems;
  const visible = collapsed ? [items[0]!, ...items.slice(items.length - (maxItems - 1))] : items;
  return (
    <Breadcrumb className={className}>
      <BreadcrumbList>
        {visible.map((item, i) => {
          const last = i === visible.length - 1;
          const content = (
            <span className="inline-flex items-center gap-1.5">
              {item.icon}
              {item.label}
            </span>
          );
          return (
            <React.Fragment key={i}>
              <BreadcrumbItem>
                {last ? (
                  <BreadcrumbPage>{content}</BreadcrumbPage>
                ) : renderLink && item.href ? (
                  <BreadcrumbLink asChild>{renderLink(item, content)}</BreadcrumbLink>
                ) : (
                  <BreadcrumbLink href={item.href}>{content}</BreadcrumbLink>
                )}
              </BreadcrumbItem>
              {!last && <BreadcrumbSeparator />}
              {collapsed && i === 0 && (
                <>
                  <BreadcrumbItem>
                    <BreadcrumbEllipsis />
                  </BreadcrumbItem>
                  <BreadcrumbSeparator />
                </>
              )}
            </React.Fragment>
          );
        })}
      </BreadcrumbList>
    </Breadcrumb>
  );
}
