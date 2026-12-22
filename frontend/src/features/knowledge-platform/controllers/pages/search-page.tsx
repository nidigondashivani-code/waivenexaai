import { useMutation } from "@tanstack/react-query";
import { Button } from "@wavenexa/ui";
import { useOrg } from "@/shared/services/hooks/use-organization";
import { retrieveKnowledgeContext, searchKnowledge, type KnowledgeQuery } from "@/features/knowledge-platform/services/api";
import type { Base, Collection, PageResult } from "@/features/knowledge-platform/models/types";
import { panel, QueryState, SelectField, TextField, textValue, useKnowledgeData } from "@/features/knowledge-platform/views/components/ui";

function Highlight({ content, query }: { content: string; query: string }) {
  const terms = [...new Set(query.match(/[\p{L}\p{N}]+/gu) ?? [])].slice(0, 25);
  if (!terms.length) return content;
  const pattern = new RegExp(`(${terms.join("|")})`, "giu");
  return content.split(pattern).map((part, index) => index % 2
    ? <mark key={index} className="rounded bg-yellow-100 px-0.5 text-yellow-950">{part}</mark> : part);
}

export function SearchPage({ retrieval = false }: { retrieval?: boolean }) {
  const { organizationId } = useOrg();
  const bases = useKnowledgeData<PageResult<Base>>("bases");
  const collections = useKnowledgeData<PageResult<Collection>>("collections");
  const run = useMutation({ mutationFn: (input: KnowledgeQuery) => retrieval
    ? retrieveKnowledgeContext(organizationId, input) : searchKnowledge(organizationId, input) });
  return <div className="space-y-4">
    <form className={`${panel} grid gap-4 @xl/workspace:grid-cols-2 @4xl/workspace:grid-cols-3`} onSubmit={(event) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      run.mutate({
        query: textValue(form, "query"), mode: textValue(form, "mode") as KnowledgeQuery["mode"],
        topK: Number(textValue(form, "topK")), consumer: retrieval ? textValue(form, "consumer") || "dashboard" : "dashboard",
        baseId: textValue(form, "baseId"), collectionId: textValue(form, "collectionId"), language: textValue(form, "language"), tag: textValue(form, "tag"),
      });
    }}>
      <div className="@xl/workspace:col-span-2"><TextField label={retrieval ? "Context query" : "Search knowledge"} name="query" required /></div>
      <SelectField label="Ranking" name="mode" required value="hybrid" options={[
        { id: "keyword", name: "Keyword" }, { id: "semantic", name: "Semantic" }, { id: "hybrid", name: "Hybrid" },
      ]} />
      <SelectField label="Knowledge base" name="baseId" options={bases.data?.items.filter((base) => !base.archivedAt) ?? []} />
      <SelectField label="Collection" name="collectionId" options={collections.data?.items ?? []} />
      <TextField label="Language code" name="language" />
      <TextField label="Tag" name="tag" />
      <TextField label="Top K" name="topK" value={8} type="number" required />
      {retrieval && <TextField label="Consumer" name="consumer" value="dashboard" />}
      <div className="@xl/workspace:col-span-2"><Button type="submit" disabled={run.isPending}>{retrieval ? "Retrieve context" : "Search"}</Button></div>
    </form>
    <QueryState pending={run.isPending} error={run.error} />
    {run.data && <>
      <p role="status" className="text-sm text-muted-foreground">{run.data.hits.length} results · {run.data.effectiveMode} · {run.data.latencyMs} ms</p>
      {run.data.hits.map((hit) => <article key={hit.chunkId} className={`${panel} space-y-2`}>
        <h2 className="font-semibold">{hit.title}</h2>
        <p className="whitespace-pre-wrap break-words text-sm"><Highlight content={hit.text} query={run.variables?.query ?? ""} /></p>
        <p className="text-xs text-muted-foreground">Revision {hit.revision} · Chunk {hit.ordinal + 1} · Characters {hit.startOffset}–{hit.endOffset}</p>
        {hit.sourceUrl && <a className="break-all text-sm text-primary underline" href={hit.sourceUrl} target="_blank" rel="noreferrer">{hit.sourceUrl}</a>}
        {retrieval && <details className="text-xs"><summary>Citation metadata</summary><pre className="overflow-auto">{JSON.stringify({
          documentId: hit.documentId, collectionId: hit.collectionId, chunkId: hit.chunkId,
          revision: hit.revision, startOffset: hit.startOffset, endOffset: hit.endOffset, score: hit.score,
        }, null, 2)}</pre></details>}
      </article>)}
    </>}
  </div>;
}
