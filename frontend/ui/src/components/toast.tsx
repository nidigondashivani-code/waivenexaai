"use client";

import { Toaster as Sonner, toast, type ToasterProps } from "sonner";
import { AlertTriangle, CheckCircle2, Info, Loader2, XCircle } from "lucide-react";
import { useTheme as useNextTheme } from "next-themes";

/**
 * Themed toast viewport. Render once near the root, then call `toast()` anywhere:
 *   toast.success("Saved")  ·  toast.error("Failed", { description })  ·  toast.promise(p, {...})
 */
export function Toaster(props: ToasterProps) {
  const { resolvedTheme } = useNextTheme();
  return (
    <Sonner
      theme={(resolvedTheme as ToasterProps["theme"]) ?? "system"}
      position="bottom-right"
      mobileOffset={16}
      gap={10}
      icons={{
        success: <CheckCircle2 className="size-4.5 text-success" />,
        error: <XCircle className="size-4.5 text-destructive" />,
        warning: <AlertTriangle className="size-4.5 text-warning" />,
        info: <Info className="size-4.5 text-info" />,
        loading: <Loader2 className="size-4.5 animate-spin text-muted-foreground" />,
      }}
      toastOptions={{
        classNames: {
          toast: "group flex-wrap [&_[data-content]]:min-w-0 [&_[data-content]]:flex-1 [overflow-wrap:anywhere] !rounded-xl !border !border-border !bg-popover !text-popover-foreground !shadow-lg !font-sans !gap-3 !p-4",
          title: "!text-sm !font-semibold",
          description: "!text-xs !text-muted-foreground",
          actionButton: "!rounded-md !bg-primary !text-primary-foreground !font-semibold",
          cancelButton: "!rounded-md !bg-muted !text-foreground",
          closeButton: "!border-border !bg-popover !text-muted-foreground hover:!text-foreground",
        },
      }}
      {...props}
    />
  );
}

export { toast };
