"use client";

import * as React from "react";
import { Button, Progress, cn } from "@wavenexa/ui-components";
import { CloudUpload, FileIcon, X } from "lucide-react";
import { formatBytes } from "./display";

export interface FileUploadProps {
  /** e.g. "image/*,application/pdf" */
  accept?: string;
  multiple?: boolean;
  /** Bytes */
  maxSize?: number;
  /** Called per accepted file; resolve when uploaded. */
  onUpload: (file: File) => Promise<unknown>;
  disabled?: boolean;
  hint?: React.ReactNode;
  className?: string;
}

interface Item {
  id: string;
  file: File;
  status: "uploading" | "done" | "error";
  error?: string;
}

/** Drag-and-drop / browse uploader with per-file status. */
export function FileUpload({ accept, multiple = true, maxSize, onUpload, disabled, hint, className }: FileUploadProps) {
  const input = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);
  const [items, setItems] = React.useState<Item[]>([]);

  const accepts = (file: File) => {
    if (!accept) return true;
    return accept.split(",").some((rule) => {
      const r = rule.trim();
      if (r.startsWith(".")) return file.name.toLowerCase().endsWith(r.toLowerCase());
      if (r.endsWith("/*")) return file.type.startsWith(r.slice(0, -1));
      return file.type === r;
    });
  };

  const handle = (files: FileList | File[]) => {
    const list = Array.from(files).slice(0, multiple ? 20 : 1);
    for (const file of list) {
      const id = `${file.name}-${file.size}-${Math.random().toString(36).slice(2)}`;
      const reject = !accepts(file) ? "This file type isn't allowed" : maxSize && file.size > maxSize ? `Larger than ${formatBytes(maxSize)}` : null;
      setItems((s): Item[] => [{ id, file, status: reject ? "error" : "uploading", error: reject ?? undefined } as Item, ...s].slice(0, 10));
      if (reject) continue;
      onUpload(file).then(
        () => setItems((s) => s.map((i): Item => (i.id === id ? { ...i, status: "done" } : i))),
        (err: Error) => setItems((s) => s.map((i): Item => (i.id === id ? { ...i, status: "error", error: err.message } : i))),
      );
    }
  };

  return (
    <div className={cn("grid gap-3", className)}>
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-disabled={disabled}
        aria-label="Upload files: drop them here or press Enter to browse"
        onClick={() => !disabled && input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && !disabled && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) handle(e.dataTransfer.files);
        }}
        className={cn(
          "flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border bg-muted/30 px-6 py-8 text-center transition-colors",
          "hover:border-primary/40 hover:bg-primary-soft/30 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
          dragging && "border-primary bg-primary-soft/50",
          disabled && "cursor-not-allowed opacity-60",
        )}
      >
        <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
          <CloudUpload className="size-5" aria-hidden />
        </span>
        <p className="text-sm font-semibold">
          Drop files here or <span className="text-primary">browse</span>
        </p>
        {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        <input ref={input} type="file" hidden accept={accept} multiple={multiple} onChange={(e) => e.target.files && handle(e.target.files)} />
      </div>
      {items.length > 0 && (
        <ul className="grid gap-2" aria-live="polite">
          {items.map((i) => (
            <li key={i.id} className="flex items-center gap-3 rounded-xl border border-border px-3 py-2">
              <FileIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2 text-sm">
                  <span className="truncate font-medium">{i.file.name}</span>
                  <span className={cn("shrink-0 text-xs", i.status === "error" ? "text-destructive" : "text-muted-foreground")}>
                    {i.status === "uploading" ? "Uploading…" : i.status === "done" ? "Uploaded" : i.error}
                  </span>
                </div>
                {i.status === "uploading" && <Progress value={65} className="mt-1.5 h-1 animate-pulse" aria-label={`Uploading ${i.file.name}`} />}
              </div>
              {i.status !== "uploading" && (
                <Button variant="ghost" size="icon-sm" aria-label="Dismiss" onClick={() => setItems((s) => s.filter((x) => x.id !== i.id))}>
                  <X />
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
