import { Badge, cn } from "@wavenexa/ui";
import { Building2, Code2, Cpu, LogIn, ShieldCheck, Users } from "lucide-react";
import type { ActivityCategory } from "@/features/foundation/activity/models/types";

export const CATEGORY_META: Record<ActivityCategory, { label: string; icon: React.ComponentType<{ className?: string }>; tile: string; badge: "info" | "soft" | "secondary" | "warning" | "success" | "outline" }> = {
  AUTH: { label: "Logins & logouts", icon: LogIn, tile: "bg-info/12 text-info-700", badge: "info" },
  USER: { label: "User actions", icon: Users, tile: "bg-primary-soft text-primary-soft-foreground", badge: "soft" },
  ORGANIZATION: { label: "Organization", icon: Building2, tile: "bg-success/12 text-success-700", badge: "success" },
  API: { label: "API & developer", icon: Code2, tile: "bg-secondary text-secondary-foreground", badge: "secondary" },
  SYSTEM: { label: "System", icon: Cpu, tile: "bg-muted text-muted-foreground", badge: "outline" },
  SECURITY: { label: "Security", icon: ShieldCheck, tile: "bg-warning/15 text-warning-700", badge: "warning" },
};

export function CategoryIcon({ category, className }: { category: ActivityCategory; className?: string }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.SYSTEM;
  const Icon = meta.icon;
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-full ring-4 ring-card", meta.tile, className)} title={meta.label}>
      <Icon className="size-3.5" aria-hidden />
    </span>
  );
}

export function CategoryBadge({ category }: { category: ActivityCategory }) {
  const meta = CATEGORY_META[category] ?? CATEGORY_META.SYSTEM;
  return (
    <Badge variant={meta.badge} size="sm">
      {meta.label}
    </Badge>
  );
}
