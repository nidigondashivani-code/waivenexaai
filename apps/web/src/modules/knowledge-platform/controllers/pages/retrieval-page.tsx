import { SearchPage } from "./search-page";

export function RetrievalPage() {
  return <SearchPage retrieval />;
}

export { retrieveKnowledgeContext } from "@/modules/knowledge-platform/services/api";
export type { KnowledgeQuery } from "@/modules/knowledge-platform/services/api";
