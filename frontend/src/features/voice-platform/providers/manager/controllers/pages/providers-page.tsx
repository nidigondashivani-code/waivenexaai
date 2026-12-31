import { transient } from "@/services/api/recovery";
import { StaleNotice } from "@/shared/views/components/recovery";
import * as React from "react";
import { dynamic } from "@/shared/controllers/router";
import { Alert, Badge, Button, Card, Skeleton } from "@wavenexa/ui";
import { MountOnOpen } from "@/shared/views/components/lazy";
import { motion, useReducedMotion } from "framer-motion";
import { Blocks, ExternalLink, KeyRound, Plus } from "lucide-react";
import { ErrorState, SectionCard, useCan } from "@/shared";
import { ProviderMark, VoicePage, type ProviderCatalogEntry, type VoiceProviderConfig } from "@/features/voice-platform/shared";
import { PROVIDER_INTERFACE_METHODS } from "@/features/voice-platform/providers/manager/models/constants";
import { useProviderMutations, useProviders } from "@/features/voice-platform/providers/manager/services/api";
import { CapabilityChips, ProviderCard } from "@/features/voice-platform/providers/manager/views/components/provider-card";

// Overlays are downloaded the first time they open.
const ApiKeyDialog = dynamic(() => import("@/features/voice-platform/providers/manager/views/components/api-key-dialog").then((m) => m.ApiKeyDialog), { loading: () => null });
const ConfigureSheet = dynamic(() => import("@/features/voice-platform/providers/manager/views/components/configure-sheet").then((m) => m.ConfigureSheet), { loading: () => null });

function CatalogCard({ entry, canManage, index }: { entry: ProviderCatalogEntry; canManage: boolean; index: number }) {
  const reduce = useReducedMotion();
  const { register } = useProviderMutations();
  return (
    <motion.li initial={reduce ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25, delay: index * 0.03 }} className="list-none">
      <Card padding="sm" className="h-full gap-3 transition-[transform,box-shadow] duration-200 hover:-translate-y-0.5 hover:shadow-md">
        <div className="flex items-start gap-3">
          <ProviderMark providerKey={entry.key} />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="font-semibold">{entry.name}</h3>
              {entry.registered ? (
                <Badge variant="success" size="sm">
                  Registered
                </Badge>
              ) : entry.available ? (
                <Badge variant="info" size="sm">
                  Available
                </Badge>
              ) : (
                <Badge variant="secondary" size="sm">
                  Coming soon
                </Badge>
              )}
            </div>
            <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{entry.description}</p>
          </div>
        </div>
        <CapabilityChips capabilities={entry.capabilities} />
        <div className="mt-auto flex items-center justify-between gap-2 pt-1">
          <a href={entry.docsUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
            Docs <ExternalLink className="size-3" aria-hidden />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          {entry.available && !entry.registered && canManage && (
            <Button size="xs" leftIcon={<Plus />} loading={register.isPending} onClick={() => register.mutate({ key: entry.key })}>
              Register
            </Button>
          )}
        </div>
      </Card>
    </motion.li>
  );
}

function ProvidersSkeleton() {
  return (
    <div className="grid gap-4" aria-busy="true" aria-label="Loading providers">
      <Card className="gap-4">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 rounded-xl" />
          <div className="grid flex-1 gap-2">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full max-w-md" />
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-16 rounded-xl" />
          ))}
        </div>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <Skeleton key={i} className="h-36 rounded-2xl" />
        ))}
      </div>
    </div>
  );
}

/** Voice Providers: connect vendors, manage API keys, test, monitor and sync their voices. */
export function VoiceProvidersPage() {
  const { data, isLoading, isFetching, error, refetch } = useProviders();
  const canManage = useCan("voice:manage");
  const [keyFor, setKeyFor] = React.useState<string | null>(null);
  const [configFor, setConfigFor] = React.useState<string | null>(null);

  const items = data?.items ?? [];
  const catalogFor = (p: VoiceProviderConfig | undefined) => data?.catalog.find((c) => c.key === p?.key);
  const keyProvider = items.find((p) => p.id === keyFor) ?? null;
  const configProvider = items.find((p) => p.id === configFor) ?? null;
  const defaultProvider = items.find((p) => p.isDefault) ?? items[0];
  const demo = defaultProvider && defaultProvider.mode === "demo";

  return (
    <VoicePage
      title="Voice Providers"
      icon="Server"
      description="Connect speech providers, manage their API keys and monitor health, usage and cost."
    >
      {error && data && transient(error) && <StaleNotice retry={() => refetch({ cancelRefetch: false })} busy={isFetching} />}
      {isLoading ? (
        <ProvidersSkeleton />
      ) : error && (!data || !transient(error)) ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <>
          {demo && defaultProvider && (
            <Alert
              variant="info"
              icon={<KeyRound />}
              title={`${defaultProvider.name} is running in demo mode`}
              action={
                canManage ? (
                  <Button size="sm" onClick={() => setKeyFor(defaultProvider.id)}>
                    Add API key
                  </Button>
                ) : undefined
              }
            >
              Add your {defaultProvider.name} API key to use real voices. Until then previews use your browser&apos;s speech engine. Keys are stored by the platform and used only
              server-side by the voice gateway.
            </Alert>
          )}

          <section aria-labelledby="registered-providers" className="grid gap-4">
            <h2 id="registered-providers" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
              Registered providers · {items.length}
            </h2>
            {items.map((p, i) => (
              <ProviderCard key={p.id} provider={p} catalog={catalogFor(p)} canManage={canManage} index={i} onApiKey={() => setKeyFor(p.id)} onConfigure={() => setConfigFor(p.id)} />
            ))}
          </section>

          <section aria-labelledby="all-providers" className="grid gap-4">
            <div>
              <h2 id="all-providers" className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
                All providers
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">Providers with an adapter can be registered today; the rest are on the roadmap.</p>
            </div>
            <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {(data?.catalog ?? []).map((c, i) => (
                <CatalogCard key={c.key} entry={c} canManage={canManage} index={i} />
              ))}
            </ul>
          </section>

          <SectionCard
            title={
              <span className="flex items-center gap-2">
                <Blocks className="size-4 text-primary" aria-hidden /> How providers plug in
              </span>
            }
            description="Every vendor sits behind one VoiceProvider adapter, so agents, profiles and the library never depend on a specific vendor. Adding a provider means one adapter and a catalog entry."
          >
            <ul className="grid gap-2 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3">
              {PROVIDER_INTERFACE_METHODS.map((m) => (
                <li key={m.name} className="min-w-0 rounded-xl border border-border bg-muted/30 px-3 py-2">
                  <code className="block truncate font-mono text-xs font-semibold text-primary">{m.name}</code>
                  <span className="text-xs text-muted-foreground">{m.description}</span>
                </li>
              ))}
            </ul>
          </SectionCard>
        </>
      )}

      <MountOnOpen open={!!keyProvider}>
        <ApiKeyDialog provider={keyProvider} open={!!keyProvider} onOpenChange={(o) => !o && setKeyFor(null)} />
      </MountOnOpen>
      <MountOnOpen open={!!configProvider}>
        <ConfigureSheet provider={configProvider} catalog={catalogFor(configProvider ?? undefined)} open={!!configProvider} onOpenChange={(o) => !o && setConfigFor(null)} />
      </MountOnOpen>
    </VoicePage>
  );
}
