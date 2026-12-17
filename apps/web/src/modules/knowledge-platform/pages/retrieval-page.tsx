import { SearchPage } from "./search-page";

export function RetrievalPage() {
  return <SearchPage retrieval />;
}

export { retrieveKnowledgeContext } from "../api";
export type { KnowledgeQuery } from "../api";
