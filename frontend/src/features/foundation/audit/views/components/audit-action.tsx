import { Badge } from "@wavenexa/ui";
import type { AuditAction } from "@/features/foundation/audit/models/types";

const META: Record<AuditAction, { label: string; variant: "success" | "info" | "destructive" }> = {
  CREATE: { label: "Created", variant: "success" },
  UPDATE: { label: "Updated", variant: "info" },
  DELETE: { label: "Deleted", variant: "destructive" },
};

export const AUDIT_ACTION_LABELS = Object.fromEntries(Object.entries(META).map(([k, v]) => [k, v.label])) as Record<AuditAction, string>;

export function AuditActionBadge({ action }: { action: AuditAction }) {
  const m = META[action];
  return (
    <Badge variant={m.variant} dot size="sm">
      {m.label}
    </Badge>
  );
}

export const humanModule = (m: string) => m.replace(/[_-]+/g, " ").replace(/^\w/, (c) => c.toUpperCase());
