import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Alert, Badge, Button } from "@wavenexa/ui";
import { RefreshCw, ShieldCheck, ShieldOff, Smartphone } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { SectionCard, formatDate } from "@/shared";
import type { AccountSecurity } from "@/features/authentication/account/models/types";

// On-demand dialogs (the setup one carries the QR encoder): each chunk downloads the first time it opens.
const SetupDialog = dynamic(() => import("./two-factor-dialogs").then((m) => m.SetupDialog), { loading: () => null });
const DisableDialog = dynamic(() => import("./two-factor-dialogs").then((m) => m.DisableDialog), { loading: () => null });
const RegenerateDialog = dynamic(() => import("./two-factor-dialogs").then((m) => m.RegenerateDialog), { loading: () => null });

/** Two-factor authentication: enrol with an authenticator app, recovery codes, turn off. */
export function TwoFactorCard({ security }: { security: AccountSecurity }) {
  const { mfa, policy } = security;
  const [dialog, setDialog] = React.useState<"setup" | "disable" | "regenerate" | null>(null);
  const required = policy.mfaRequiredBy;

  return (
    <SectionCard
      title="Two-factor authentication"
      description="Protect your account with a 6-digit code from an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…) in addition to your password."
      action={
        mfa.enabled ? (
          <Badge variant="success" dot>
            On
          </Badge>
        ) : (
          <Badge variant="secondary" dot>
            Off
          </Badge>
        )
      }
    >
      {required.length > 0 && !mfa.enabled && (
        <Alert variant="warning" title="Required by your organization">
          {required.join(", ")} require{required.length === 1 ? "s" : ""} two-factor authentication. Turn it on to keep access.
        </Alert>
      )}
      {mfa.enabled ? (
        <div className="grid gap-4">
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border p-4">
            <span className="grid size-10 place-items-center rounded-xl bg-success/12 text-success-700">
              <ShieldCheck className="size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">Authenticator app</p>
              <p className="text-xs text-muted-foreground">On since {mfa.enabledAt ? formatDate(mfa.enabledAt) : "—"}</p>
            </div>
            <Badge variant={mfa.recoveryCodesRemaining <= 3 ? "warning" : "secondary"}>
              {mfa.recoveryCodesRemaining} recovery code{mfa.recoveryCodesRemaining === 1 ? "" : "s"} left
            </Badge>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" leftIcon={<RefreshCw />} onClick={() => setDialog("regenerate")}>
              New recovery codes
            </Button>
            <Button variant="ghost" size="sm" leftIcon={<ShieldOff />} className="text-destructive" onClick={() => setDialog("disable")}>
              Turn off
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-dashed border-border p-4">
          <span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary">
            <Smartphone className="size-5" aria-hidden />
          </span>
          <p className="min-w-0 flex-1 text-sm text-muted-foreground">Takes about a minute. You&apos;ll need your phone.</p>
          <Button leftIcon={<ShieldCheck />} onClick={() => setDialog("setup")}>
            Set up 2FA
          </Button>
        </div>
      )}
      <MountOnOpen open={dialog === "setup"}>
        <SetupDialog open={dialog === "setup"} onClose={() => setDialog(null)} />
      </MountOnOpen>
      <MountOnOpen open={dialog === "disable"}>
        <DisableDialog open={dialog === "disable"} onClose={() => setDialog(null)} hasPassword={security.hasPassword} requiredBy={required} />
      </MountOnOpen>
      <MountOnOpen open={dialog === "regenerate"}>
        <RegenerateDialog open={dialog === "regenerate"} onClose={() => setDialog(null)} />
      </MountOnOpen>
    </SectionCard>
  );
}
