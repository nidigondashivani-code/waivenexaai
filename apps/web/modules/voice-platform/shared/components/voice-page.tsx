"use client";

import * as React from "react";
import { PageShell, type PageShellProps } from "@/foundation/shared/components/page-shell";
import { SiteIcon, type IconName } from "@/lib/icons";

/**
 * Page frame for every Voice Platform screen: PageShell with the "Voice Platform" eyebrow and the
 * `voice:read` gate by default.
 */
export function VoicePage({ icon, permission = "voice:read", ...props }: Omit<PageShellProps, "icon" | "eyebrow"> & { icon: IconName }) {
  return <PageShell {...props} permission={permission} eyebrow="Voice Platform" icon={<SiteIcon name={icon} />} />;
}
