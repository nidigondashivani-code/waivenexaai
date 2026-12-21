import * as React from "react";
import { Button, Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, SearchInput, Skeleton } from "@wavenexa/ui";
import { motion, useReducedMotion } from "framer-motion";
import { Gauge, SearchX } from "lucide-react";
import { ApiError } from "@/services/api/client";
import { AgentMultiPicker, formatLatency, type VoiceKnowledgeSource } from "@/features/voice-platform/shared";
import { useKnowledgeMutations, useKnowledgeSearch } from "@/features/voice-platform/knowledge/services/api";

const SUGGESTIONS = ["How do I reset my password?", "What is the refund policy?", "Book an appointment", "Where is my order?"];

/** Ask the source a question and see the ranked passages an agent would retrieve. */
export function SearchDialog({ source, onClose }: { source: VoiceKnowledgeSource | null; onClose: () => void }) {
  const reduce = useReducedMotion();
  const [draft, setDraft] = React.useState("");
  const [query, setQuery] = React.useState("");
  React.useEffect(() => {
    setDraft("");
    setQuery("");
  }, [source?.id]);
  const search = useKnowledgeSearch(source?.id ?? null, query, source?.base?.id);
  const run = (q: string) => {
    setDraft(q);
    setQuery(q.trim());
  };

  return (
    <Dialog open={!!source} onOpenChange={(o) => !o && onClose()}>
      <DialogContent size="lg">
        <DialogHeader>
          <DialogTitle>Test search</DialogTitle>
          <DialogDescription>Simulated retrieval from {source?.name}: the passages an agent would ground its answer on.</DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(e) => {
            e.preventDefault();
            run(draft);
          }}
        >
          <SearchInput value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Ask a question a caller might ask…" aria-label="Search query" className="min-w-0 flex-1" maxLength={300} autoFocus />
          <Button type="submit" disabled={!draft.trim()} loading={search.isFetching}>
            Search
          </Button>
        </form>
        {!query && (
          <div className="flex flex-wrap gap-2">
            {SUGGESTIONS.map((s) => (
              <button key={s} type="button" onClick={() => run(s)} className="rounded-full border border-border bg-surface px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground">
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="grid min-h-24 gap-2" aria-live="polite">
          {search.isFetching && !search.data ? (
            Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-16 w-full rounded-xl" />)
          ) : search.error ? (
            <p className="rounded-xl border border-destructive/25 bg-destructive/8 p-3 text-sm text-destructive">{search.error instanceof ApiError ? search.error.message : "Search failed."}</p>
          ) : search.data ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {search.data.results.length} result{search.data.results.length === 1 ? "" : "s"} for “{search.data.query}”
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Gauge className="size-3.5" aria-hidden /> {formatLatency(search.data.latencyMs)}
                </span>
              </div>
              {search.data.results.length === 0 ? (
                <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border p-6 text-sm text-muted-foreground">
                  <SearchX className="size-5" aria-hidden /> No passages matched.
                </div>
              ) : (
                <ol className="grid gap-2">
                  {search.data.results.map((r, i) => (
                    <motion.li
                      key={`${r.title}-${i}`}
                      initial={reduce ? false : { opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.05 }}
                      className="grid gap-1.5 rounded-xl border border-border bg-card p-3"
                    >
                      <div className="flex min-w-0 items-start justify-between gap-3">
                        <p className="min-w-0 text-sm font-semibold">
                          <span className="mr-1.5 text-muted-foreground tabular-nums">{i + 1}.</span>
                          {r.title}
                        </p>
                        <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-bold tabular-nums text-primary">{r.score.toFixed(2)}</span>
                      </div>
                      <p className="text-xs text-muted-foreground">{r.snippet}</p>
                      <div className="h-1 overflow-hidden rounded-full bg-muted" role="presentation">
                        <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${Math.round(r.score * 100)}%` }} transition={{ duration: reduce ? 0 : 0.5, delay: i * 0.05 }} />
                      </div>
                    </motion.li>
                  ))}
                </ol>
              )}
            </>
          ) : (
            <p className="py-4 text-center text-sm text-muted-foreground">Results appear here, ranked by relevance score.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Choose which agents can use a source (keeps agents' knowledge in sync). */
export function ConnectAgentsDialog({ source, onClose }: { source: VoiceKnowledgeSource | null; onClose: () => void }) {
  const { setAgents } = useKnowledgeMutations();
  const [value, setValue] = React.useState<string[]>([]);
  React.useEffect(() => setValue(source?.agentIds ?? []), [source]);
  return (
    <Dialog open={!!source} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Connect agents</DialogTitle>
          <DialogDescription>Agents connected to {source?.name} search it during calls.</DialogDescription>
        </DialogHeader>
        <AgentMultiPicker id="ks-connect-agents" value={value} onChange={setValue} />
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button loading={setAgents.isPending} onClick={() => source && setAgents.mutate({ id: source.id, agentIds: value }, { onSuccess: onClose })}>
            Save connections
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
