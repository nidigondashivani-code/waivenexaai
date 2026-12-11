"use client";

import * as React from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
  Input,
  Label,
} from "@wavenexa/ui-components";
import { AlertTriangle } from "lucide-react";

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  /** Red button + warning icon */
  destructive?: boolean;
  /** Require typing this text (e.g. a name) to enable the button. */
  typeToConfirm?: string;
  onConfirm: () => Promise<unknown> | unknown;
}

const ConfirmContext = React.createContext<((opts: ConfirmOptions) => void) | null>(null);

/**
 * App-wide confirmation modal: `const confirm = useConfirm(); confirm({ title, destructive, onConfirm })`.
 * Keeps the dialog open with a spinner until `onConfirm` settles, and closes only on success.
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [opts, setOpts] = React.useState<ConfirmOptions | null>(null);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [typed, setTyped] = React.useState("");

  const confirm = React.useCallback((o: ConfirmOptions) => {
    setOpts(o);
    setTyped("");
    setOpen(true);
  }, []);

  const run = async () => {
    if (!opts) return;
    setBusy(true);
    try {
      await opts.onConfirm();
      setOpen(false);
    } catch {
      /* the mutation already toasted the error; keep the dialog open */
    } finally {
      setBusy(false);
    }
  };

  const blocked = !!opts?.typeToConfirm && typed.trim() !== opts.typeToConfirm;

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent size="sm">
          {opts && (
            <>
              <DialogHeader>
                {opts.destructive && (
                  <DialogIcon tone="destructive" className="mb-2">
                    <AlertTriangle />
                  </DialogIcon>
                )}
                <DialogTitle>{opts.title}</DialogTitle>
                {opts.description && <DialogDescription>{opts.description}</DialogDescription>}
              </DialogHeader>
              {opts.typeToConfirm && (
                <div className="grid gap-2">
                  <Label htmlFor="confirm-text">
                    Type <span className="font-mono font-semibold">{opts.typeToConfirm}</span> to confirm
                  </Label>
                  <Input id="confirm-text" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
                </div>
              )}
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button variant={opts.destructive ? "destructive" : "primary"} onClick={run} loading={busy} disabled={blocked}>
                  {opts.confirmLabel ?? (opts.destructive ? "Delete" : "Confirm")}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm() {
  const ctx = React.useContext(ConfirmContext);
  if (!ctx) throw new Error("useConfirm must be used within <ConfirmProvider>");
  return ctx;
}
