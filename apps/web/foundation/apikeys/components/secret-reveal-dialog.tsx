"use client";

import * as React from "react";
import { Alert, Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogIcon, DialogTitle } from "@wavenexa/ui-components";
import { KeyRound } from "lucide-react";
import { CopyButton } from "../../shared";

export interface RevealedSecret {
  title: string;
  description?: React.ReactNode;
  /** e.g. "API key", "Signing secret", "Client secret" */
  label: string;
  value: string;
  /** Extra non-secret details shown above (e.g. the OAuth client id). */
  details?: React.ReactNode;
}

/**
 * One-time secret reveal. The value is only ever in memory here; closing requires confirming it was
 * copied, because the API never returns it again.
 */
export function SecretRevealDialog({ secret, onClose }: { secret: RevealedSecret | null; onClose: () => void }) {
  const [ack, setAck] = React.useState(false);
  React.useEffect(() => setAck(false), [secret?.value]);
  const fieldId = React.useId();

  return (
    <Dialog open={!!secret} onOpenChange={(o) => !o && ack && onClose()}>
      <DialogContent size="md" showClose={false} onEscapeKeyDown={(e) => !ack && e.preventDefault()} onPointerDownOutside={(e) => e.preventDefault()}>
        {secret && (
          <>
            <DialogHeader>
              <DialogIcon tone="success" className="mb-2">
                <KeyRound />
              </DialogIcon>
              <DialogTitle>{secret.title}</DialogTitle>
              {secret.description && <DialogDescription>{secret.description}</DialogDescription>}
            </DialogHeader>
            {secret.details}
            <div className="grid gap-2">
              <label htmlFor={fieldId} className="text-sm font-semibold">
                {secret.label}
              </label>
              <div className="flex items-center gap-2">
                <input
                  id={fieldId}
                  readOnly
                  value={secret.value}
                  onFocus={(e) => e.currentTarget.select()}
                  className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-muted/40 px-3 font-mono text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30"
                  spellCheck={false}
                  autoComplete="off"
                />
                <CopyButton value={secret.value} size="sm" label="Copy" />
              </div>
            </div>
            <Alert variant="warning" title="Copy it now">
              This is the only time it will be shown. Store it in a secret manager; if you lose it, generate a new one.
            </Alert>
            <label className="flex items-center gap-2.5 text-sm">
              <Checkbox checked={ack} onCheckedChange={(c) => setAck(c === true)} />
              I have copied and stored it securely
            </label>
            <DialogFooter>
              <Button onClick={onClose} disabled={!ack}>
                Done
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
