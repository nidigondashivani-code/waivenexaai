"use client";

import * as React from "react";
import { cn } from "@wavenexa/ui-components";
import { CopyButton } from "../../shared";

const TOKEN = /("(?:\\u[a-fA-F0-9]{4}|\\[^u]|[^\\"])*"(?:\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g;

function classFor(token: string): string {
  if (token.startsWith('"')) return token.trimEnd().endsWith(":") ? "text-primary" : "text-success-700";
  if (token === "true" || token === "false") return "text-warning-700";
  if (token === "null") return "text-muted-foreground";
  return "text-info-700";
}

/** Highlights a JSON string (keys, strings, numbers, literals) without dangerouslySetInnerHTML. */
function highlight(text: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) out.push(text.slice(last, i));
    out.push(
      <span key={i} className={classFor(m[0])}>
        {m[0]}
      </span>,
    );
    last = i + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Pretty-printed value: objects as highlighted JSON; strings that parse as JSON are formatted too. */
export function JsonViewer({ value, className, maxHeight = "max-h-80", label }: { value: unknown; className?: string; maxHeight?: string; label?: string }) {
  const text = React.useMemo(() => {
    if (typeof value === "string") {
      try {
        return JSON.stringify(JSON.parse(value), null, 2);
      } catch {
        return value;
      }
    }
    return JSON.stringify(value, null, 2) ?? "";
  }, [value]);
  const isJson = typeof value !== "string" || text !== value;

  return (
    <div className={cn("relative rounded-xl border border-border bg-muted/40", className)}>
      <div className="absolute right-1.5 top-1.5">
        <CopyButton value={text} label={label ? `Copy ${label}` : "Copy"} />
      </div>
      <pre className={cn("overflow-auto p-3 pr-10 font-mono text-xs leading-relaxed scrollbar-thin", maxHeight)} aria-label={label}>
        <code>{text === "" ? <span className="text-muted-foreground">(empty)</span> : isJson ? highlight(text) : text}</code>
      </pre>
    </div>
  );
}

/** Code sample with a copy button. */
export function CodeBlock({ code, className, label }: { code: string; className?: string; label?: string }) {
  return (
    <div className={cn("relative rounded-xl border border-border bg-muted/30", className)}>
      <div className="absolute right-1.5 top-1.5">
        <CopyButton value={code} label={label ? `Copy ${label}` : "Copy code"} />
      </div>
      <pre className="max-h-96 overflow-auto p-4 pr-11 font-mono text-xs leading-relaxed scrollbar-thin" aria-label={label}>
        <code>{code}</code>
      </pre>
    </div>
  );
}
