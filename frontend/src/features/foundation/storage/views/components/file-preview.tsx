import * as React from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, Skeleton } from "@wavenexa/ui";
import { Download } from "lucide-react";
import { ErrorState, formatBytes, useOrg } from "@/shared";
import { fetchFileBlob } from "@/features/foundation/storage/services/api";
import type { StoredFile } from "@/features/foundation/storage/models/types";

/** Image preview fetched with the bearer token as a blob and shown through an object URL. */
export function FilePreviewDialog({ file, onClose, onDownload }: { file: StoredFile | null; onClose: () => void; onDownload: (f: StoredFile) => void }) {
  const { organizationId } = useOrg();
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<unknown>(null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (!file) return;
    const ctrl = new AbortController();
    let objectUrl: string | null = null;
    setUrl(null);
    setError(null);
    fetchFileBlob(organizationId, file.id, ctrl.signal).then(
      (blob) => {
        objectUrl = URL.createObjectURL(blob);
        setUrl(objectUrl);
      },
      (err: unknown) => {
        if ((err as Error).name !== "AbortError") setError(err);
      },
    );
    return () => {
      ctrl.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [file, organizationId, attempt]);

  return (
    <Dialog open={!!file} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle className="truncate pr-8">{file?.name ?? "Preview"}</DialogTitle>
          {file && (
            <DialogDescription>
              {file.mimeType} · {formatBytes(file.size)}
            </DialogDescription>
          )}
        </DialogHeader>
        <div className="grid min-h-64 place-items-center overflow-hidden rounded-xl border border-border bg-muted/40">
          {error ? (
            <ErrorState error={error} onRetry={() => setAttempt((a) => a + 1)} className="border-0" />
          ) : url && file ? (
            // eslint-disable-next-line @next/next/no-img-element -- blob: object URL, not optimisable by next/image
            <img src={url} alt={file.name} className="max-h-[65dvh] w-auto max-w-full object-contain" />
          ) : (
            <Skeleton className="h-64 w-full rounded-none" aria-label="Loading preview" />
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
          {file && (
            <Button leftIcon={<Download />} onClick={() => onDownload(file)}>
              Download
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
