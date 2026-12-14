import { SearchPage } from "../search/page";

export function RetrievalPage() {
  return <SearchPage retrieval />;
}

export { retrieveKnowledgeContext } from "../shared/api";
export type { KnowledgeQuery } from "../shared/api";
