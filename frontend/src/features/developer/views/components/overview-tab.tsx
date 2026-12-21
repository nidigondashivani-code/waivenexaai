import { Badge, Button, Skeleton } from "@wavenexa/ui";
import { Activity, AppWindow, BookOpen, ExternalLink, KeyRound, ShieldCheck, UserRound, Webhook } from "lucide-react";
import { API_DOCS_URL } from "@/layouts/dashboard/header/menus";
import { API_URL } from "@/services/api/client";
import { CodeValue, ErrorState, SectionCard, StatWidget, formatNumber, useOrg } from "@/shared";
import { useDeveloperOverview } from "@/features/developer/services/api";

export const orgBaseUrl = (organizationId: string) => `${API_URL}/organizations/${organizationId}`;
export const OPENAPI_JSON_URL = `${API_DOCS_URL}/json`;

const STEPS = [
  { title: "Create a key", body: "Generate an organization API key (API Keys page) or a personal access token (Access tokens tab). Copy it: it's shown once." },
  { title: "Pick scopes", body: "Give the key only the permissions it needs. Requests outside its scopes get 403 API_KEY_SCOPE_MISSING." },
  { title: "Send the header", body: "Add x-api-key: wnk_… to every request. Keys belong to one organization; use the organization-scoped base URL." },
  { title: "Receive events", body: "Add a webhook endpoint to get signed POSTs when things change, instead of polling." },
];

/** Base URLs, docs links, usage counters and a four-step quickstart. */
export function OverviewTab({ onNavigate }: { onNavigate: (tab: string) => void }) {
  const { organizationId } = useOrg();
  const { data, isLoading, error, refetch } = useDeveloperOverview();
  const base = orgBaseUrl(organizationId);

  return (
    <div className="grid grid-cols-1 gap-6">
      {error ? (
        <ErrorState error={error} onRetry={() => refetch()} />
      ) : (
        <div className="grid grid-cols-1 gap-4 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
          {isLoading || !data ? (
            Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-28 rounded-2xl" />)
          ) : (
            <>
              <StatWidget label="API requests (24h)" value={formatNumber(data.counts.requests24h)} icon={<Activity />} hint={`${formatNumber(data.counts.errors24h)} errors`} tone={data.counts.errors24h ? "warning" : "primary"} />
              <StatWidget label="Active API keys" value={data.counts.apiKeys} icon={<KeyRound />} href="/dashboard/api-keys" />
              <StatWidget label="Your access tokens" value={data.counts.personalTokens} icon={<UserRound />} tone="info" />
              <StatWidget label="Webhook endpoints" value={data.counts.webhooks} icon={<Webhook />} tone="success" href="/dashboard/webhooks" />
            </>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 @3xl/workspace:grid-cols-2">
        <SectionCard title="Connection details" description="Everything a client needs to talk to this organization.">
          <dl className="grid grid-cols-1 gap-4 text-sm">
            <div className="grid grid-cols-1 gap-1.5">
              <dt className="text-muted-foreground">API base URL</dt>
              <dd>
                <CodeValue value={API_URL} />
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <dt className="text-muted-foreground">Organization base URL</dt>
              <dd>
                <CodeValue value={base} />
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <dt className="text-muted-foreground">Organization ID</dt>
              <dd>
                <CodeValue value={organizationId} />
              </dd>
            </div>
            <div className="grid grid-cols-1 gap-1.5">
              <dt className="text-muted-foreground">Authentication</dt>
              <dd className="flex flex-wrap gap-1.5">
                <Badge variant="secondary" className="max-w-full whitespace-normal font-mono">
                  x-api-key: wnk_…
                </Badge>
                <Badge variant="outline" className="max-w-full whitespace-normal font-mono">
                  Authorization: Bearer wnk_…
                </Badge>
              </dd>
            </div>
          </dl>
        </SectionCard>

        <SectionCard title="Documentation" description="Interactive reference generated from the live API.">
          <div className="grid grid-cols-1 gap-3">
            <a href={API_DOCS_URL} target="_blank" rel="noreferrer" className="group flex items-center gap-3 rounded-xl border border-border p-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft/30">
              <BookOpen className="size-5 text-primary" aria-hidden />
              <span className="grid min-w-0 flex-1 grid-cols-1">
                <span className="text-sm font-semibold">API reference (Swagger)</span>
                <span className="text-xs text-muted-foreground">Every endpoint, schema and error code. Try requests with your key.</span>
              </span>
              <ExternalLink className="size-4 text-muted-foreground" aria-hidden />
            </a>
            <a href={OPENAPI_JSON_URL} target="_blank" rel="noreferrer" className="group flex items-center gap-3 rounded-xl border border-border p-3.5 transition-colors hover:border-primary/40 hover:bg-primary-soft/30">
              <AppWindow className="size-5 text-primary" aria-hidden />
              <span className="grid min-w-0 flex-1 grid-cols-1">
                <span className="text-sm font-semibold">OpenAPI document (JSON)</span>
                <span className="text-xs text-muted-foreground">Generate a typed client in any language.</span>
              </span>
              <ExternalLink className="size-4 text-muted-foreground" aria-hidden />
            </a>
            <Button variant="soft" className="w-fit" onClick={() => onNavigate("snippets")}>
              See code snippets
            </Button>
          </div>
        </SectionCard>
      </div>

      <SectionCard title="Quickstart" description="From zero to your first authenticated request.">
        <ol className="grid grid-cols-1 gap-4 @xl/workspace:grid-cols-2 @5xl/workspace:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="grid content-start gap-2 rounded-xl border border-border p-4">
              <span className="grid size-7 place-items-center rounded-full bg-primary-soft text-xs font-bold text-primary-soft-foreground">{i + 1}</span>
              <span className="text-sm font-semibold">{s.title}</span>
              <span className="text-xs leading-relaxed text-muted-foreground">{s.body}</span>
            </li>
          ))}
        </ol>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 text-success" aria-hidden />
          Keys are stored hashed, can never exceed their creator&apos;s permissions, and every request is logged in the Logs tab.
        </div>
      </SectionCard>
    </div>
  );
}
