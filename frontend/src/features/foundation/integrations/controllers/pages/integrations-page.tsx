import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "@/shared/controllers/router";
import { Button, Card, SearchInput, Skeleton, cn, toast } from "@wavenexa/ui";
import { AlertTriangle, Plug, PlugZap, Settings2 } from "lucide-react";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { EmptyCard, ErrorState, PageShell, TimeAgo, humanize, useCan, useDebouncedValue, useIdParam, lazyOverlay } from "@/shared";
import { useIntegrations } from "@/features/foundation/integrations/services/api";
import { INTEGRATION_CATEGORIES, hasCredentials, oauthBlocked, type IntegrationCategory, type IntegrationProvider } from "@/features/foundation/integrations/models/types";
import { IntegrationStatusBadge, ProviderLogo } from "@/features/foundation/integrations/views/components/provider-badges";

const ConnectDialog = lazyOverlay(() => import("@/features/foundation/integrations/views/components/connect-dialog").then((m) => m.ConnectDialog), (p) => p.open);
const IntegrationDetailSheet = lazyOverlay(() => import("@/features/foundation/integrations/views/components/integration-detail").then((m) => m.IntegrationDetailSheet), (p) => !!p.providerKey);

/**
 * Integrations gallery: searchable, category-filtered provider cards with connection status,
 * connect dialog (credentials or OAuth), detail drawer (`?id=<provider>`), and the OAuth return
 * handler (`?provider=&result=connected|error&message=`).
 */
export function IntegrationsPage() {
  const [search, setSearch] = React.useState("");
  const [category, setCategory] = React.useState<IntegrationCategory | undefined>();
  const debounced = useDebouncedValue(search.trim(), 300);
  const { data, isLoading, isFetching, error, refetch } = useIntegrations({ search: debounced || undefined, category });
  const canManage = useCan("integration:manage");
  const [detailKey, setDetailKey] = useIdParam();
  const [connecting, setConnecting] = React.useState<IntegrationProvider | null>(null);
  const [connectOpen, setConnectOpen] = React.useState(false);

  useOAuthReturn();

  const openConnect = (p: IntegrationProvider) => {
    setConnecting(p);
    setConnectOpen(true);
  };

  const connectedCount = data?.filter((p) => p.connection?.status === "CONNECTED").length ?? 0;
  const errorCount = data?.filter((p) => p.connection?.status === "ERROR").length ?? 0;
  const filtered = !!debounced || !!category;

  return (
    <PageShell
      title="Integrations"
      description="Connect the tools your organization already uses. Credentials are verified with the provider and encrypted at rest."
      icon={<Plug />}
      permission="integration:read"
    >
      <div className="grid grid-cols-1 gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:flex-wrap lg:items-center">
          <SearchInput
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search integrations"
            aria-label="Search integrations"
            wrapperClassName="lg:max-w-xs"
            size="sm"
          />
          <div role="group" aria-label="Filter by category" className="flex flex-wrap gap-1.5">
            <CategoryChip active={!category} onClick={() => setCategory(undefined)}>
              All
            </CategoryChip>
            {INTEGRATION_CATEGORIES.map((c) => (
              <CategoryChip key={c} active={category === c} onClick={() => setCategory(category === c ? undefined : c)}>
                {c}
              </CategoryChip>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs text-muted-foreground lg:ml-auto" aria-live="polite">
            {isFetching && !isLoading && <span>Updating…</span>}
            {data && !filtered && (
              <span>
                <span className="font-semibold text-foreground">{connectedCount}</span> connected
                {errorCount > 0 && (
                  <>
                    {" · "}
                    <span className="font-semibold text-destructive">{errorCount}</span> need attention
                  </>
                )}
              </span>
            )}
          </div>
        </div>

        {isLoading ? (
          <div className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-3" aria-busy="true" aria-label="Loading integrations">
            {Array.from({ length: 6 }, (_, i) => (
              <Card key={i} padding="sm" className="gap-3">
                <div className="flex items-center gap-3">
                  <Skeleton className="size-11 rounded-xl" />
                  <div className="grid flex-1 gap-1.5">
                    <Skeleton className="h-4 w-32" />
                    <Skeleton className="h-3 w-20" />
                  </div>
                </div>
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-8 w-28" />
              </Card>
            ))}
          </div>
        ) : error ? (
          <ErrorState error={error} onRetry={() => refetch()} />
        ) : !data?.length ? (
          <EmptyCard
            icon={<Plug />}
            title={filtered ? "No integrations match" : "No integrations available"}
            description={filtered ? "Try a different search or category." : "This server doesn't offer any integrations yet."}
            action={
              filtered ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setCategory(undefined);
                  }}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ul className="grid grid-cols-1 gap-4 @2xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-3" aria-label="Integrations">
            {data.map((p) => (
              <li key={p.key} className="contents">
                <ProviderCard
                  provider={p}
                  canManage={canManage}
                  onOpen={() => setDetailKey(p.key)}
                  onConnect={() => openConnect(p)}
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <MountOnOpen open={!!detailKey}>
        <IntegrationDetailSheet
          providerKey={detailKey}
          onClose={() => setDetailKey(null)}
          onConnect={(p) => {
            setDetailKey(null);
            openConnect(p);
          }}
        />
      </MountOnOpen>
      <MountOnOpen open={connectOpen}>
        <ConnectDialog provider={connecting} open={connectOpen} onOpenChange={setConnectOpen} />
      </MountOnOpen>
    </PageShell>
  );
}

function CategoryChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "h-8 rounded-full border px-3 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/30",
        active ? "border-primary bg-primary-soft text-primary-soft-foreground" : "border-border bg-surface text-muted-foreground hover:border-ink-300 hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function ProviderCard({
  provider,
  canManage,
  onOpen,
  onConnect,
}: {
  provider: IntegrationProvider;
  canManage: boolean;
  onOpen: () => void;
  onConnect: () => void;
}) {
  const c = provider.connection;
  const connected = hasCredentials(provider);
  const blocked = oauthBlocked(provider);
  return (
    <Card padding="sm" className="h-full gap-3 transition-[box-shadow,border-color] duration-200 hover:border-primary/30 hover:shadow-md">
      <div className="flex items-start gap-3">
        <ProviderLogo provider={provider} />
        <div className="min-w-0 flex-1">
          <h3 className="truncate font-semibold">{provider.name}</h3>
          <p className="text-xs text-muted-foreground">{provider.category}</p>
        </div>
        <IntegrationStatusBadge provider={provider} />
      </div>
      <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{provider.description}</p>
      {c?.status === "ERROR" && c.lastError ? (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <AlertTriangle className="mt-px size-3.5 shrink-0" aria-hidden />
          <span className="line-clamp-2">{c.lastError}</span>
        </p>
      ) : connected ? (
        <p className="truncate text-xs text-muted-foreground">
          {c?.accountLabel ? <span className="font-medium text-foreground">{c.accountLabel} · </span> : null}
          Checked <TimeAgo value={c?.lastCheckedAt} fallback="never" />
        </p>
      ) : blocked ? (
        <p className="text-xs text-muted-foreground">Not configured on this server</p>
      ) : null}
      <div className="mt-auto flex flex-wrap items-center gap-2 pt-1">
        {canManage && !connected && (
          <Button size="sm" leftIcon={<PlugZap />} disabled={blocked} onClick={onConnect}>
            Connect
          </Button>
        )}
        <Button size="sm" variant={canManage && !connected ? "ghost" : "outline"} leftIcon={<Settings2 />} onClick={onOpen} aria-label={`${provider.name} details`}>
          {connected && canManage ? "Manage" : "Details"}
        </Button>
      </div>
    </Card>
  );
}

/** After the OAuth round-trip the API redirects to `?provider=&result=connected|error&message=`. */
function useOAuthReturn() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const handled = React.useRef<string | null>(null);
  const result = params.get("result");
  const provider = params.get("provider");
  const message = params.get("message");

  React.useEffect(() => {
    if (!result || !provider) return;
    const sig = `${provider}:${result}:${message ?? ""}`;
    if (handled.current === sig) return;
    handled.current = sig;
    const label = humanize(provider);
    if (result === "connected") toast.success(`${label} connected`, { description: "The connection is ready to use." });
    else toast.error(`Couldn't connect ${label}`, { description: message || "Authorization didn't complete. Please try again." });
    const next = new URLSearchParams(params.toString());
    next.delete("result");
    next.delete("provider");
    next.delete("message");
    // Open the provider's detail drawer after a successful connection.
    if (result === "connected") next.set("id", provider);
    router.replace(next.size ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [result, provider, message, params, pathname, router]);
}
