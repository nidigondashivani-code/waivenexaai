import * as React from "react";
import {
  Alert,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogIcon,
  DialogTitle,
  FormField,
  PasswordInput,
  toast,
} from "@wavenexa/ui";
import { KeyRound, ShieldCheck, Trash2 } from "lucide-react";
import { TimeAgo, useConfirm } from "@/shared";
import { getProviderDefinition } from "@/features/voice-platform/providers/services/catalog";
import { formatLatency, type ProviderApiKeyResult, type VoiceProviderConfig } from "@/features/voice-platform/shared";
import { useProviderMutations } from "@/features/voice-platform/providers/manager/services/api";

/** Set, rotate or remove a provider's API key. The key is sent once, stored by the platform and never shown again. */
export function ApiKeyDialog({ provider, open, onOpenChange }: { provider: VoiceProviderConfig | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { setKey, removeKey } = useProviderMutations();
  const confirm = useConfirm();
  const [value, setValue] = React.useState("");
  const [result, setResult] = React.useState<ProviderApiKeyResult | null>(null);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const inputId = React.useId();

  React.useEffect(() => {
    if (open) {
      setValue("");
      setResult(null);
      setFieldError(null);
    }
  }, [open, provider?.id]);

  if (!provider) return null;
  const hint = getProviderDefinition(provider.key)?.apiKeyHint;
  const hasKey = !!provider.apiKeyMasked;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      setFieldError("Enter the API key.");
      return;
    }
    setFieldError(null);
    setKey.mutate(
      { id: provider.id, apiKey: value.trim() },
      {
        onSuccess: (r) => {
          setResult(r);
          setValue("");
          if (r.test.ok) {
            toast.success(`${provider.name} connected`, { description: "Live voices are ready. Sync voices to bring them into the library." });
            onOpenChange(false);
          }
        },
        onError: (err) => setFieldError(err.message),
      },
    );
  };

  const remove = () =>
    confirm({
      title: `Remove the ${provider.name} API key?`,
      description: "The provider goes back to demo mode: previews use your browser's speech engine and synced voices stop producing real audio.",
      confirmLabel: "Remove key",
      destructive: true,
      onConfirm: async () => {
        await removeKey.mutateAsync(provider);
        onOpenChange(false);
      },
    });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md">
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogIcon>
              <KeyRound />
            </DialogIcon>
            <DialogTitle>{hasKey ? `Rotate ${provider.name} API key` : `Add ${provider.name} API key`}</DialogTitle>
            <DialogDescription>
              Keys are stored by the platform and used only server-side by the voice gateway. They're never shown again or sent to the browser.
            </DialogDescription>
          </DialogHeader>

          {hasKey && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 px-3 py-2.5 text-sm">
              <span className="flex min-w-0 items-center gap-2">
                <ShieldCheck className="size-4 shrink-0 text-success" aria-hidden />
                <span className="text-muted-foreground">Current key</span>
                <code className="truncate font-mono text-xs font-semibold">{provider.apiKeyMasked}</code>
              </span>
              <span className="text-xs text-muted-foreground">
                Updated <TimeAgo value={provider.apiKeyUpdatedAt} />
              </span>
            </div>
          )}

          <FormField label={hasKey ? "New API key" : "API key"} htmlFor={inputId} error={fieldError} description={hint ? `${provider.name} keys start with "${hint}".` : undefined} required>
            <PasswordInput
              id={inputId}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={hint ? `${hint}…` : "Paste your API key"}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={!!fieldError}
            />
          </FormField>

          {result && !result.test.ok && (
            <Alert variant="destructive" title="Connection test failed">
              {result.test.message} The key was saved so you can retry or replace it.
            </Alert>
          )}
          {result?.warning && <Alert variant="warning">{result.warning}</Alert>}
          {result?.test.ok && (
            <Alert variant="success" title="Connected">
              Latency {formatLatency(result.test.latencyMs)}
            </Alert>
          )}

          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            {hasKey ? (
              <Button type="button" variant="ghost" className="text-destructive" leftIcon={<Trash2 />} onClick={remove}>
                Remove key
              </Button>
            ) : (
              <span />
            )}
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" loading={setKey.isPending}>
                Save & test connection
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
