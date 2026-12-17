import * as React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@wavenexa/ui";
import { isChunkLoadError } from "@/shared/services/utils/chunk-error";

/** Body of the top-level route error boundary (src/controllers/routes/boundaries.tsx): what happened and a way out, without technical detail. */
export function RouteError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const download = isChunkLoadError(error);
  React.useEffect(() => {
    console.error("[route error]", error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto flex max-w-lg flex-col items-center gap-4 px-4 py-16 text-center">
      <div className="grid size-12 place-items-center rounded-xl bg-destructive/10 text-destructive">
        <AlertTriangle className="size-5" aria-hidden />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-bold">{download ? "This page couldn't be loaded" : "Something went wrong"}</h1>
        <p className="text-sm text-muted-foreground">
          {download ? "Check your connection, then reload the page." : "We couldn't show this page. Please try again."}
        </p>
        {error.digest && <p className="font-mono text-2xs text-muted-foreground">Reference: {error.digest}</p>}
      </div>
      {/* A failed download stays failed until the page reloads. */}
      <Button variant="outline" leftIcon={<RefreshCw />} onClick={download ? () => window.location.reload() : reset}>
        {download ? "Reload" : "Try again"}
      </Button>
    </div>
  );
}
