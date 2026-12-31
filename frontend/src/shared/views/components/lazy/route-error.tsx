import { reportFailure } from "@/services/api/recovery";
import * as React from "react";
import { Button } from "@wavenexa/ui";
import { AlertTriangle, RotateCw } from "lucide-react";

/** A lazily loaded chunk that failed to download, usually after a deploy or a dropped connection. */
function isChunkError(error: Error) {
  return error.name === "ChunkLoadError" || /Loading (CSS )?chunk|dynamically imported module|Failed to fetch/i.test(error.message);
}


export function RouteError({ error, reset, className }: { error: Error & { digest?: string }; reset: () => void; className?: string }) {
  const chunk = isChunkError(error);

  React.useEffect(() => {
    reportFailure(error, "render");
  }, [error]);

  return (
    <div role="alert" className={className ?? "grid min-h-[50vh] place-items-center p-6"}>
      <div className="grid max-w-md justify-items-center gap-4 text-center">
        <span className="grid size-12 place-items-center rounded-2xl bg-warning/10 text-warning">
          <AlertTriangle className="size-6" aria-hidden />
        </span>
        <h2 className="text-xl font-bold tracking-tight">{chunk ? "Page download interrupted" : "This page couldn't be displayed"}</h2>
        <p className="text-sm text-muted-foreground">
          {chunk
            ? "Part of the app couldn't be downloaded. It may have just been updated, or your connection dropped."
            : "We couldn't display this page. Try again or contact support if the problem continues."}
        </p>
        <Button onClick={reset}>
          <RotateCw /> Try Again
        </Button>
        {error.digest && <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>}
      </div>
    </div>
  );
}
