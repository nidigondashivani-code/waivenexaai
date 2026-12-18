import { branding } from "@/config/branding";
import * as React from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormField,
  Input,
  OtpInput,
  PasswordInput,
  Spinner,
  toast,
} from "@wavenexa/ui";
import { Download, KeyRound } from "lucide-react";
import { ApiError } from "@/services/api/client";
import { CopyButton } from "@/shared";
import { useAccountMutations } from "@/features/authentication/account/services/api";
import type { MfaSetup } from "@/features/authentication/account/models/types";
import { QrCode } from "./qr-code";

// The two-factor card's dialogs (set up with a QR code, turn off, regenerate recovery codes), loaded on first open.

const errorText = (err: unknown) => (err instanceof ApiError ? err.message : "Something went wrong. Please try again.");

function RecoveryCodes({ codes }: { codes: string[] }) {
  const text = codes.join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([`${branding.name} recovery codes\nEach code works once.\n\n${text}\n`], { type: "text/plain" }));
    const a = Object.assign(document.createElement("a"), { href: url, download: "gavox-recovery-codes.txt" });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return (
    <div className="grid gap-3">
      <Alert variant="warning" title="Save these codes now">
        They are shown only once. Each code signs you in one time if you lose your phone.
      </Alert>
      <ul className="grid grid-cols-2 gap-2 rounded-xl border border-border bg-muted/40 p-4 font-mono text-sm" aria-label="Recovery codes">
        {codes.map((c) => (
          <li key={c} className="tabular-nums">
            {c}
          </li>
        ))}
      </ul>
      <div className="flex gap-2">
        <CopyButton value={text} label="Copy codes" size="sm" />
        <Button variant="outline" size="sm" leftIcon={<Download />} onClick={download}>
          Download
        </Button>
      </div>
    </div>
  );
}

export function SetupDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { setupMfa, enableMfa } = useAccountMutations();
  const [setup, setSetup] = React.useState<MfaSetup | null>(null);
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [codes, setCodes] = React.useState<string[] | null>(null);
  const [showSecret, setShowSecret] = React.useState(false);
  const started = React.useRef(false);

  React.useEffect(() => {
    if (!open) {
      started.current = false;
      setSetup(null);
      setCode("");
      setError(null);
      setCodes(null);
      setShowSecret(false);
      return;
    }
    if (started.current) return;
    started.current = true;
    setupMfa.mutateAsync().then(setSetup, (err) => setError(errorText(err)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const verify = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code from your app.");
    setError(null);
    try {
      const res = await enableMfa.mutateAsync({ code: value });
      setCodes(res.recoveryCodes);
      toast.success("Two-factor authentication is on");
    } catch (err) {
      setError(errorText(err));
      setCode("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && !enableMfa.isPending && onClose()}>
      <DialogContent size="md">
        <DialogHeader>
          <DialogTitle>{codes ? "Save your recovery codes" : "Set up two-factor authentication"}</DialogTitle>
          <DialogDescription>
            {codes ? "Store them somewhere safe, like a password manager." : "Scan the QR code with your authenticator app, then enter the code it shows."}
          </DialogDescription>
        </DialogHeader>
        {codes ? (
          <RecoveryCodes codes={codes} />
        ) : !setup ? (
          error ? (
            <Alert variant="destructive" title={error} />
          ) : (
            <div className="grid place-items-center py-10" aria-busy="true">
              <Spinner />
            </div>
          )
        ) : (
          <div className="grid gap-5">
            <div className="grid justify-items-center gap-3">
              <div className="rounded-2xl border border-border p-3 shadow-xs">
                <QrCode value={setup.otpauthUrl} size={184} label={`QR code to add ${setup.account} to your authenticator app`} />
              </div>
              <Button variant="link" size="sm" onClick={() => setShowSecret((s) => !s)}>
                {showSecret ? "Hide setup key" : "Can't scan? Enter the key manually"}
              </Button>
              {showSecret && (
                <div className="grid w-full gap-1 text-center">
                  <code className="break-all rounded-lg bg-muted px-3 py-2 font-mono text-sm tracking-wider">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code>
                  <div className="flex justify-center gap-2">
                    <CopyButton value={setup.secret} label="Copy key" size="sm" />
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Account: {setup.account} · Type: time-based · 6 digits · 30 seconds
                  </p>
                </div>
              )}
            </div>
            <div className="grid justify-items-center gap-2">
              <span className="text-sm font-semibold" id="mfa-setup-code">
                Code from your app
              </span>
              <OtpInput
                aria-label="6-digit code from your authenticator app"
                value={code}
                onChange={setCode}
                onComplete={(v) => void verify(v)}
                invalid={!!error}
                disabled={enableMfa.isPending}
                autoFocus
              />
              {error && (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              )}
            </div>
          </div>
        )}
        <DialogFooter>
          {codes ? (
            <Button onClick={onClose}>I&apos;ve saved my codes</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose} disabled={enableMfa.isPending}>
                Cancel
              </Button>
              <Button onClick={() => void verify()} loading={enableMfa.isPending} disabled={!setup}>
                Turn on
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function DisableDialog({ open, onClose, hasPassword, requiredBy }: { open: boolean; onClose: () => void; hasPassword: boolean; requiredBy: string[] }) {
  const { disableMfa } = useAccountMutations();
  const [mode, setMode] = React.useState<"password" | "code">(hasPassword ? "password" : "code");
  const [value, setValue] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setMode(hasPassword ? "password" : "code");
      setValue("");
      setError(null);
    }
  }, [open, hasPassword]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) return setError(mode === "password" ? "Enter your password." : "Enter a code.");
    const body = mode === "password" ? { password: value } : /^\d{6}$/.test(value.trim()) ? { code: value.trim() } : { recoveryCode: value.trim() };
    try {
      await disableMfa.mutateAsync(body);
      onClose();
    } catch (err) {
      setError(errorText(err));
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <form onSubmit={submit} className="grid gap-4" noValidate>
          <DialogHeader>
            <DialogTitle>Turn off two-factor authentication?</DialogTitle>
            <DialogDescription>Your account will be protected by your password only.</DialogDescription>
          </DialogHeader>
          {requiredBy.length > 0 && (
            <Alert variant="warning" title="You will lose access">
              {requiredBy.join(", ")} require{requiredBy.length === 1 ? "s" : ""} 2FA. You won&apos;t be able to open {requiredBy.length === 1 ? "it" : "them"} until you turn it back on.
            </Alert>
          )}
          {error && <Alert variant="destructive" title={error} />}
          {mode === "password" ? (
            <FormField label="Confirm with your password" required>
              <PasswordInput autoComplete="current-password" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
            </FormField>
          ) : (
            <FormField label="Authentication code or recovery code" required>
              <Input inputMode="text" autoComplete="one-time-code" placeholder="123456 or abcde-fghij" value={value} onChange={(e) => setValue(e.target.value)} autoFocus />
            </FormField>
          )}
          {hasPassword && (
            <Button type="button" variant="link" size="sm" className="justify-self-start px-0" onClick={() => { setMode(mode === "password" ? "code" : "password"); setValue(""); setError(null); }}>
              {mode === "password" ? "Use an authentication code instead" : "Use my password instead"}
            </Button>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="destructive" loading={disableMfa.isPending}>
              Turn off 2FA
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RegenerateDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { regenerateCodes } = useAccountMutations();
  const [code, setCode] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [codes, setCodes] = React.useState<string[] | null>(null);

  React.useEffect(() => {
    if (open) {
      setCode("");
      setError(null);
      setCodes(null);
    }
  }, [open]);

  const submit = async (value = code) => {
    if (!/^\d{6}$/.test(value)) return setError("Enter the 6-digit code from your app.");
    try {
      const res = await regenerateCodes.mutateAsync({ code: value });
      setCodes(res.recoveryCodes);
    } catch (err) {
      setError(errorText(err));
      setCode("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="sm">
        <DialogHeader>
          <DialogTitle>{codes ? "Your new recovery codes" : "Generate new recovery codes"}</DialogTitle>
          <DialogDescription>{codes ? "Your previous codes no longer work." : "Your current codes stop working. Confirm with a code from your app."}</DialogDescription>
        </DialogHeader>
        {codes ? (
          <RecoveryCodes codes={codes} />
        ) : (
          <div className="grid justify-items-center gap-2">
            <OtpInput aria-label="6-digit code from your authenticator app" value={code} onChange={setCode} onComplete={(v) => void submit(v)} invalid={!!error} autoFocus />
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {error}
              </p>
            )}
          </div>
        )}
        <DialogFooter>
          {codes ? (
            <Button onClick={onClose}>Done</Button>
          ) : (
            <>
              <Button variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button leftIcon={<KeyRound />} onClick={() => void submit()} loading={regenerateCodes.isPending}>
                Generate
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
