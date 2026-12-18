import { Badge, cn } from "@wavenexa/ui";
import { StatusBadge } from "@/shared";
import type { IntegrationProvider } from "@/features/foundation/integrations/models/types";

/** "Microsoft Teams" → "MT", "Google" → "G", "REST API" → "RA". */
function lettermark(name: string) {
  const words = name.replace(/[^\p{L}\p{N}\s-]/gu, "").split(/[\s-]+/).filter(Boolean);
  return words.length > 1 ? (words[0]![0]! + words[1]![0]!).toUpperCase() : (words[0]?.slice(0, 1) ?? "?").toUpperCase();
}

/** Dark or light text, whichever reads better on the brand colour (WCAG relative luminance). */
function textOn(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return "#FFFFFF";
  const n = parseInt(m[1]!, 16);
  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  // Contrast against white vs. slate-900 (relative luminance ≈ 0.0089).
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.0589 ? "#FFFFFF" : "#0F172A";
}

/** Lettermark tile in the provider's brand colour (no external brand assets). */
export function ProviderLogo({ provider, size = "md", className }: { provider: Pick<IntegrationProvider, "name" | "brandColor">; size?: "sm" | "md" | "lg"; className?: string }) {
  const bg = /^#[0-9a-f]{6}$/i.test(provider.brandColor) ? provider.brandColor : "#2563EB";
  return (
    <span
      aria-hidden
      className={cn(
        "grid shrink-0 place-items-center font-extrabold tracking-tight shadow-sm ring-1 ring-black/5",
        size === "sm" && "size-8 rounded-lg text-xs",
        size === "md" && "size-11 rounded-xl text-sm",
        size === "lg" && "size-14 rounded-2xl text-lg",
        className,
      )}
      style={{ backgroundColor: bg, color: textOn(bg) }}
    >
      {lettermark(provider.name)}
    </span>
  );
}

/** Connection status pill; providers never connected read "Not connected". */
export function IntegrationStatusBadge({ provider, className }: { provider: IntegrationProvider; className?: string }) {
  if (!provider.connection)
    return (
      <Badge variant="outline" size="sm" className={cn("text-muted-foreground", className)}>
        Not connected
      </Badge>
    );
  return <StatusBadge status={provider.connection.status} className={className} />;
}

export const AUTH_LABELS: Record<IntegrationProvider["authType"], string> = {
  oauth2: "OAuth 2.0",
  api_key: "API key",
  basic: "Username & password",
  none: "No credentials",
};
