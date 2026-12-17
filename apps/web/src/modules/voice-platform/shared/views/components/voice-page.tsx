import * as React from "react";
import { PageShell, type PageShellProps } from "@/shared/views/components/page-shell";
import { SiteIcon, type IconName } from "@/shared/views/icons";

/**
 * Page frame for every Voice Platform screen: PageShell with the "Voice Platform" eyebrow and the
 * `voice:read` gate by default.
 */
export function VoicePage({ icon, permission = "voice:read", ...props }: Omit<PageShellProps, "icon" | "eyebrow"> & { icon: IconName }) {
  return <PageShell {...props} permission={permission} eyebrow="Voice Platform" icon={<SiteIcon name={icon} />} />;
}
