import * as React from "react";
import { cn } from "@wavenexa/ui";
import { qrSvgPath } from "@/features/authentication/account/services/utils/qr";

/** Crisp, scalable QR code rendered as a single SVG path (no external library, no network). */
export function QrCode({ value, size = 192, label = "QR code", className }: { value: string; size?: number; label?: string; className?: string }) {
  const qr = React.useMemo(() => {
    try {
      return qrSvgPath(value);
    } catch {
      return null;
    }
  }, [value]);
  if (!qr) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      width={size}
      height={size}
      viewBox={`0 0 ${qr.size} ${qr.size}`}
      shapeRendering="crispEdges"
      className={cn("rounded-xl bg-white", className)}
    >
      <rect width={qr.size} height={qr.size} fill="#ffffff" />
      <path d={qr.path} fill="#0f172a" />
    </svg>
  );
}
