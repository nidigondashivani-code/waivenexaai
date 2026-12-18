import { branding } from "@/config/branding";
import { Alert, Badge, Button, Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, Skeleton } from "@wavenexa/ui";
import { ExternalLink, KeyRound, PlugZap, RefreshCw, ShieldCheck, Unplug } from "lucide-react";
import { ErrorState, KeyValue, TimeAgo, UserCell, formatDateTime, useCan, useConfirm } from "@/shared";
import { useIntegration, useIntegrationMutations } from "@/features/foundation/integrations/services/api";
import { hasCredentials, isOAuth, oauthBlocked, type IntegrationProvider } from "@/features/foundation/integrations/models/types";
import { NotConfiguredNotice } from "./connect-dialog";
import { AUTH_LABELS, IntegrationStatusBadge, ProviderLogo } from "./provider-badges";

export interface IntegrationDetailSheetProps {
  providerKey: string | null;
  onClose: () => void;
  /** Open the connect / update-credentials dialog for this provider. */
  onConnect: (p: IntegrationProvider) => void;
}

/** Connection details and management actions for one provider (`?id=<provider key>` deep link). */
export function IntegrationDetailSheet({ providerKey, onClose, onConnect }: IntegrationDetailSheetProps) {
  const { data, isLoading, error, refetch } = useIntegration(providerKey);
  const canManage = useCan("integration:manage");

  return (
    <Sheet open={!!providerKey} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="right" className="w-full gap-0 sm:max-w-lg">
        <SheetHeader className="border-b border-border">
          <div className="flex items-center gap-3">
            {data ? <ProviderLogo provider={data} /> : <Skeleton className="size-11 rounded-xl" />}
            <div className="min-w-0">
              <SheetTitle className="flex flex-wrap items-center gap-2">
                {data?.name ?? "Integration"}
                {data && <IntegrationStatusBadge provider={data} />}
              </SheetTitle>
              <SheetDescription>{data ? `${data.category} · ${AUTH_LABELS[data.authType]}` : "Loading…"}</SheetDescription>
            </div>
          </div>
        </SheetHeader>
        <div className="grid flex-1 content-start gap-6 overflow-y-auto p-5 scrollbar-thin">
          {isLoading ? (
            <div className="grid gap-3" aria-busy="true" aria-label="Loading integration">
              <Skeleton className="h-12" />
              <Skeleton className="h-40" />
              <Skeleton className="h-10 w-48" />
            </div>
          ) : error ? (
            <ErrorState error={error} onRetry={() => refetch()} />
          ) : data ? (
            <DetailBody provider={data} canManage={canManage} onConnect={onConnect} />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function DetailBody({ provider, canManage, onConnect }: { provider: IntegrationProvider; canManage: boolean; onConnect: (p: IntegrationProvider) => void }) {
  const { test, reconnect, disconnect, startOAuth } = useIntegrationMutations();
  const confirm = useConfirm();
  const c = provider.connection;
  const connected = hasCredentials(provider);
  const blocked = oauthBlocked(provider);
  const scopes = c?.scopes.length ? c.scopes : provider.scopes;
  const configEntries = Object.entries(c?.config ?? {}).filter(([, v]) => v);
  const hintEntries = Object.entries(c?.credentialHints ?? {});
  const labelFor = (key: string) => provider.fields.find((f) => f.key === key)?.label ?? key;

  const connect = () => {
    if (isOAuth(provider) && provider.fields.length === 0) startOAuth.mutate({ key: provider.key });
    else onConnect(provider);
  };

  return (
    <>
      <p className="text-sm text-muted-foreground">{provider.description}</p>

      {c?.status === "ERROR" && c.lastError && (
        <Alert variant="destructive" title="Last check failed">
          {c.lastError}
        </Alert>
      )}
      {!connected && blocked && <NotConfiguredNotice provider={provider} />}

      {c ? (
        <KeyValue
          items={[
            { label: "Status", value: <IntegrationStatusBadge provider={provider} /> },
            { label: "Account", value: c.accountLabel ?? <span className="text-muted-foreground">—</span> },
            { label: "Connected by", value: <UserCell user={c.connectedBy} /> },
            { label: "Connected", value: c.connectedAt ? <TimeAgo value={c.connectedAt} /> : <span className="text-muted-foreground">—</span> },
            { label: "Last checked", value: <TimeAgo value={c.lastCheckedAt} /> },
            ...(c.tokenExpiresAt ? [{ label: "Token expires", value: formatDateTime(c.tokenExpiresAt) }] : []),
            ...configEntries.map(([k, v]) => ({ label: labelFor(k), value: <span className="break-all">{v}</span> })),
            ...hintEntries.map(([k, v]) => ({ label: labelFor(k), value: <span className="font-mono text-xs">{v}</span> })),
          ]}
        />
      ) : (
        <div className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          Not connected yet.{canManage ? ` Connect it to let ${branding.name} use this service on your organization's behalf.` : " Ask an organization admin to connect it."}
        </div>
      )}

      {scopes.length > 0 && (
        <section aria-labelledby="integration-scopes" className="grid gap-2">
          <h3 id="integration-scopes" className="flex items-center gap-2 text-sm font-semibold">
            <ShieldCheck className="size-4 text-muted-foreground" aria-hidden /> {c?.scopes.length ? "Granted scopes" : "Requested scopes"}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {scopes.map((s) => (
              <li key={s}>
                <Badge variant="outline" size="sm" className="font-mono">
                  {s}
                </Badge>
              </li>
            ))}
          </ul>
        </section>
      )}

      <a href={provider.docsUrl} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-primary hover:underline">
        {provider.name} documentation <ExternalLink className="size-3.5" aria-hidden />
      </a>

      {canManage && (
        <div className="flex flex-wrap gap-2 border-t border-border pt-5">
          {connected ? (
            <>
              {provider.supportsTest && (
                <Button variant="outline" leftIcon={<PlugZap />} loading={test.isPending} onClick={() => test.mutate(provider)}>
                  Test connection
                </Button>
              )}
              <Button variant="outline" leftIcon={<RefreshCw />} loading={reconnect.isPending} disabled={blocked} onClick={() => reconnect.mutate(provider)}>
                Reconnect
              </Button>
              {provider.fields.length > 0 && (
                <Button variant="outline" leftIcon={<KeyRound />} onClick={() => onConnect(provider)}>
                  Update credentials
                </Button>
              )}
              <Button
                variant="ghost"
                className="text-destructive hover:bg-destructive/10"
                leftIcon={<Unplug />}
                onClick={() =>
                  confirm({
                    title: `Disconnect ${provider.name}?`,
                    description: `Stored credentials and tokens are deleted. Anything in ${branding.name} that relies on this connection stops working until it's connected again.`,
                    confirmLabel: "Disconnect",
                    destructive: true,
                    onConfirm: () => disconnect.mutateAsync(provider),
                  })
                }
              >
                Disconnect
              </Button>
            </>
          ) : (
            <Button leftIcon={<PlugZap />} disabled={blocked} loading={startOAuth.isPending} onClick={connect}>
              {isOAuth(provider) && provider.fields.length === 0 ? `Connect with ${provider.name}` : `Connect ${provider.name}`}
            </Button>
          )}
        </div>
      )}
    </>
  );
}
