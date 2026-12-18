import { Metrics, type Analytics } from "./dashboard-page";
import { DataTable, QueryState, useKnowledgeData } from "@/features/knowledge-platform/views/components/ui";

export function AnalyticsPage() {
  const query = useKnowledgeData<Analytics>("analytics");
  const data = query.data;
  if (!data) return <QueryState pending={query.isPending} error={query.error} />;
  return <div className="space-y-5">
    <p className="text-sm text-muted-foreground">Last 30 days</p>
    <Metrics entries={[
      ["Search requests", data.searches], ["Searches with no results", data.failedSearches],
      ["Retrieval requests", data.retrievals], ["Mean retrieval latency", data.latencyMs === null ? "—" : `${Math.round(data.latencyMs)} ms`],
    ]} />
    <div className="grid gap-5 xl:grid-cols-2">
      <section className="space-y-2"><h2 className="font-semibold">Most searched topics</h2>
        <DataTable headers={["Query", "Searches"]} rows={data.topics.map((topic) => [topic.query, topic._count])} /></section>
      <section className="space-y-2"><h2 className="font-semibold">Top collections</h2>
        <DataTable headers={["Collection", "Searches"]} rows={data.collections.map((item) => [item.name, item.count])} /></section>
      <section className="space-y-2"><h2 className="font-semibold">Popular documents</h2>
        <DataTable headers={["Document", "Searches"]} rows={data.documents.map((item) => [item.title, item.count])} /></section>
    </div>
  </div>;
}
