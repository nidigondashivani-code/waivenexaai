import { DataTable, QueryState, panel, showDate, useKnowledgeData } from "@/features/knowledge-platform/views/components/ui";
import type { Version } from "@/features/knowledge-platform/models/types";

interface Dashboard {
  bases: number; indexedDocuments: number; storageBytes: number;
  versions: { status: string; _count: number }[];
  languages: { language: string; _count: number }[];
  latest: { id: string; title: string; createdAt: string }[];
  queue: (Version & { document: { id: string; title: string } })[];
}

export interface Analytics {
  searches: number; failedSearches: number; retrievals: number; failedRetrievals: number; latencyMs: number | null;
  topics: { query: string; _count: number }[];
  usage: { consumer: string; _count: number }[];
  documents: { id: string; title: string; count: number }[];
  collections: { id: string; name: string; count: number }[];
}

export function Metrics({ entries }: { entries: [string, string | number][] }) {
  return <dl className="grid grid-cols-1 gap-3 @lg/workspace:grid-cols-2 @4xl/workspace:grid-cols-4">{entries.map(([label, value]) => <div key={label} className={panel}>
    <dt className="text-sm text-muted-foreground">{label}</dt><dd className="mt-2 text-2xl font-semibold text-primary">{value}</dd>
  </div>)}</dl>;
}

export function DashboardPage({ showAnalytics }: { showAnalytics: boolean }) {
  const query = useKnowledgeData<Dashboard>("dashboard", true, true);
  const analytics = useKnowledgeData<Analytics>("analytics", showAnalytics);
  const data = query.data;
  if (!data) return <QueryState pending={query.isPending} error={query.error} />;
  const stats = analytics.data;
  const rate = stats?.retrievals ? `${Math.round(100 * (stats.retrievals - stats.failedRetrievals) / stats.retrievals)}%` : "—";
  const metrics: [string, string | number][] = [
    ["Knowledge bases", data.bases], ["Documents indexed", data.indexedDocuments],
    ["Indexing jobs", data.versions.reduce((total, version) => total + version._count, 0)],
    ["Stored text", `${(data.storageBytes / 1024 / 1024).toFixed(2)} MiB`], ["Languages", data.languages.length],
  ];
  if (showAnalytics) metrics.push(["Search requests (30 days)", stats?.searches ?? "—"], ["Retrieval success rate", rate], ["AI retrievals (30 days)", stats?.retrievals ?? "—"]);
  return <div className="space-y-5">
    <Metrics entries={metrics} />
    <QueryState error={analytics.error} />
    <div className="grid grid-cols-1 gap-5 @4xl/workspace:grid-cols-2">
      <section className="space-y-2"><h2 className="font-semibold">Recently uploaded documents</h2>
        <DataTable headers={["Document", "Uploaded"]} rows={data.latest.map((item) => [item.title, showDate(item.createdAt)])} /></section>
      <section className="space-y-2"><h2 className="font-semibold">Processing queue</h2>
        <DataTable headers={["Document", "Revision", "Status"]} rows={data.queue.map((item) => [item.document.title, item.revision, item.status])} /></section>
      <section className="space-y-2"><h2 className="font-semibold">Document languages</h2>
        <DataTable headers={["Language", "Documents"]} rows={data.languages.map((item) => [item.language, item._count])} /></section>
      {stats && <section className="space-y-2"><h2 className="font-semibold">AI usage by consumer</h2>
        <DataTable headers={["Consumer", "Retrieval requests"]} rows={stats.usage.map((item) => [item.consumer, item._count])} /></section>}
    </div>
  </div>;
}
